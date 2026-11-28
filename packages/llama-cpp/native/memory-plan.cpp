#include "llama.h"
#include "llama-ext.h"
#include "ggml-backend.h"
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <iomanip>
#include <iostream>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#endif
#ifndef MEMORY_PLAN_ENGINE_COMMIT
#define MEMORY_PLAN_ENGINE_COMMIT "unknown"
#endif

using Model = std::unique_ptr<llama_model, decltype(&llama_model_free)>;
using Context = std::unique_ptr<llama_context, decltype(&llama_free)>;
struct Bytes {
    uint64_t model=0, context=0, compute=0;
    uint64_t total() const { return model+context+compute; }
};
using Devices = std::map<std::string, Bytes>;
struct Snapshot { Devices devices; uint32_t actual_context=0; Devices target,draft; };
struct Options {
    std::string model, library_dir, cache_k="f16", cache_v="f16",flash_attention="auto",split_mode="none";
    uint32_t context=0, batch=512, ubatch=256, parallel=1, drafts=2;
    int gpu_layers=-1,main_gpu=0;
    std::vector<float> tensor_split;
};

static ggml_type cache_type(const std::string & name) {
    for(int i=0;i<GGML_TYPE_COUNT;i++) {
        const char * candidate=ggml_type_name((ggml_type)i);
        if(candidate&&name==candidate)return (ggml_type)i;
    }
    throw std::runtime_error("Unknown cache type: "+name);
}
static Devices memory(llama_context * ctx,bool include_weights) {
    Devices result;
    for(const auto & row:llama_get_memory_breakdown(ctx)) {
        const auto buft=row.first;
        if(ggml_backend_buft_is_host(buft))continue;
        const auto device=ggml_backend_buft_get_device(buft);
        if(!device)continue;
        const auto type=ggml_backend_dev_type(device);
        if(type!=GGML_BACKEND_DEVICE_TYPE_GPU&&type!=GGML_BACKEND_DEVICE_TYPE_IGPU)continue;
        auto & bytes=result[ggml_backend_dev_name(device)];
        bytes.model+=include_weights?row.second.model:0;
        bytes.context+=row.second.context;
        bytes.compute+=row.second.compute;
    }
    return result;
}
static Snapshot measure(llama_model * model,const Options & options,uint32_t tokens,bool mtp) {
    auto params=llama_context_default_params();
    params.n_ctx=tokens;
    params.n_batch=options.batch;
    params.n_ubatch=options.ubatch;
    params.n_seq_max=options.parallel;
    params.n_rs_seq=mtp?options.drafts:0;
    params.n_outputs_max=std::min(options.batch,options.parallel*(1+(mtp?options.drafts:0)));
    params.flash_attn_type=options.flash_attention=="on"?LLAMA_FLASH_ATTN_TYPE_ENABLED:options.flash_attention=="off"?LLAMA_FLASH_ATTN_TYPE_DISABLED:LLAMA_FLASH_ATTN_TYPE_AUTO;
    params.type_k=cache_type(options.cache_k);
    params.type_v=cache_type(options.cache_v);
    params.kv_unified=false;
    params.no_perf=true;
    Context target(llama_init_from_model(model,params),llama_free);
    if(!target)throw std::runtime_error("Cannot estimate target context");
    Context draft(nullptr,llama_free);
    if(mtp) {
        params.ctx_type=LLAMA_CONTEXT_TYPE_MTP;
        params.n_rs_seq=0;
        params.ctx_other=target.get();
        draft.reset(llama_init_from_model(model,params));
        if(!draft)throw std::runtime_error("This model/build cannot construct an embedded MTP context");
        llama_set_embeddings_nextn(target.get(),true,false);
        llama_set_embeddings_nextn(draft.get(),true,true);
    }
    // Reserve graph shapes only. No weights, KV buffers or inference are allocated.
    const auto reserve=[&](llama_context * ctx){
        const uint32_t n=std::min(options.ubatch,llama_n_ctx(ctx));
        if(!llama_graph_reserve(ctx,n,options.parallel,std::min(n,params.n_outputs_max)))throw std::runtime_error("Graph sizing failed");
    };
    reserve(target.get());
    const auto target_memory=memory(target.get(),true);
    auto result=target_memory;Devices draft_memory;
    if(draft) {
        reserve(draft.get());
        // Both contexts share the same model. Count its weights once.
        draft_memory=memory(draft.get(),false);
        for(const auto & row:draft_memory) {
            result[row.first].context+=row.second.context;
            result[row.first].compute+=row.second.compute;
        }
    }
    return {result,llama_n_ctx(target.get()),target_memory,draft_memory};
}
static bool fits(const Snapshot & value,const Snapshot & budget) {
    for(const auto & row:value.devices) {
        const auto found=budget.devices.find(row.first);
        if(found==budget.devices.end()||row.second.total()>found->second.total())return false;
    }
    return true;
}
static uint64_t sum(const Devices & devices) {
    uint64_t value=0;for(const auto & row:devices)value+=row.second.total();return value;
}
static uint64_t head_tensor_bytes(const std::string & path,int first,int last){
    using Metadata=std::unique_ptr<gguf_context,decltype(&gguf_free)>;
    Metadata initial(gguf_init_from_file(path.c_str(),{true,nullptr}),gguf_free);
    if(!initial)throw std::runtime_error("Cannot inspect GGUF tensor directory");
    const auto count_key=gguf_find_key(initial.get(),"split.count");
    const int count=count_key<0?1:gguf_get_val_u16(initial.get(),count_key);
    if(count<1||count>4096)throw std::runtime_error("Invalid GGUF split count");
    std::vector<std::string> paths{path};
    if(count>1){
        const auto no_key=gguf_find_key(initial.get(),"split.no");
        if(no_key<0)throw std::runtime_error("Missing GGUF split index");
        std::vector<char> prefix(path.size()+32),filename(path.size()+64);
        if(llama_split_prefix(prefix.data(),prefix.size(),path.c_str(),gguf_get_val_u16(initial.get(),no_key),count)<=0)throw std::runtime_error("Cannot resolve GGUF split prefix");
        paths.clear();
        for(int i=0;i<count;i++){
            if(llama_split_path(filename.data(),filename.size(),prefix.data(),i,count)<=0)throw std::runtime_error("Cannot resolve GGUF split filename");
            paths.emplace_back(filename.data());
        }
    }
    uint64_t bytes=0;
    for(const auto & filename:paths){
        Metadata metadata(gguf_init_from_file(filename.c_str(),{true,nullptr}),gguf_free);
        if(!metadata)throw std::runtime_error("Cannot inspect a GGUF split tensor directory");
        for(int64_t i=0;i<gguf_get_n_tensors(metadata.get());i++){
            const std::string name=gguf_get_tensor_name(metadata.get(),i);
            if(name.rfind("blk.",0)!=0)continue;
            char * end=nullptr;const auto layer=std::strtol(name.c_str()+4,&end,10);
            if(end&&*end=='.'&&layer>=first&&layer<last)bytes+=gguf_get_tensor_size(metadata.get(),i);
        }
    }
    return bytes;
}
static void print_devices(const Devices & devices) {
    std::cout<<'[';bool comma=false;
    for(const auto & row:devices) {
        if(comma)std::cout<<',';comma=true;
        std::cout<<"{\"id\":"<<std::quoted(row.first)<<",\"modelBytes\":"<<row.second.model
                 <<",\"contextBytes\":"<<row.second.context<<",\"computeBytes\":"<<row.second.compute<<'}';
    }
    std::cout<<']';
}
static void print_usage(const Snapshot & snapshot){
    std::cout<<'[';bool comma=false;
    for(const auto & row:snapshot.devices){
        if(comma)std::cout<<',';comma=true;
        const auto main=snapshot.target.find(row.first),draft=snapshot.draft.find(row.first);
        const Bytes m=main==snapshot.target.end()?Bytes{}:main->second;
        const Bytes d=draft==snapshot.draft.end()?Bytes{}:draft->second;
        std::cout<<"{\"id\":"<<std::quoted(row.first)<<",\"weightsBytes\":"<<m.model
                 <<",\"cacheBytes\":"<<m.context<<",\"draftCacheBytes\":"<<d.context
                 <<",\"computeBytes\":"<<m.compute<<",\"draftComputeBytes\":"<<d.compute<<'}';
    }
    std::cout<<']';
}
static int run(const std::vector<std::string> & args) {
    Options options;
    for(size_t i=0;i<args.size();i+=2) {
        if(i+1==args.size())throw std::runtime_error("Each argument requires a value");
        const auto & key=args[i];const auto & value=args[i+1];
        if(key=="--model")options.model=value;
        else if(key=="--library-dir")options.library_dir=value;
        else if(key=="--cache-k")options.cache_k=value;
        else if(key=="--cache-v")options.cache_v=value;
        else if(key=="--context")options.context=std::stoul(value);
        else if(key=="--batch")options.batch=std::stoul(value);
        else if(key=="--ubatch")options.ubatch=std::stoul(value);
        else if(key=="--parallel")options.parallel=std::stoul(value);
        else if(key=="--drafts")options.drafts=std::stoul(value);
        else if(key=="--gpu-layers")options.gpu_layers=std::stoi(value);
        else if(key=="--flash-attn")options.flash_attention=value;
        else if(key=="--split-mode")options.split_mode=value;
        else if(key=="--main-gpu")options.main_gpu=std::stoi(value);
        else if(key=="--tensor-split"){
            size_t start=0;
            do{const auto end=value.find(',',start);options.tensor_split.push_back(std::stof(value.substr(start,end-start)));if(end==std::string::npos)break;start=end+1;}while(start<value.size());
        }
        else throw std::runtime_error("Unknown argument: "+key);
    }
    if(options.model.empty()||options.library_dir.empty()||options.context<256||options.batch<1||options.ubatch<1||options.parallel<1||options.drafts<1||options.drafts>16)throw std::runtime_error("Invalid or missing memory-plan arguments");
    if(options.flash_attention!="on"&&options.flash_attention!="off"&&options.flash_attention!="auto")throw std::runtime_error("Invalid flash attention selection");
    if(options.split_mode!="none"&&options.split_mode!="layer"&&options.split_mode!="row")throw std::runtime_error("Invalid GPU split mode");
#ifdef _WIN32
    const int count=MultiByteToWideChar(CP_UTF8,0,options.library_dir.c_str(),-1,nullptr,0);
    std::wstring directory(count,L'\0');MultiByteToWideChar(CP_UTF8,0,options.library_dir.c_str(),-1,directory.data(),count);
    if(!SetDllDirectoryW(directory.c_str()))throw std::runtime_error("Cannot set the configured engine library directory");
#endif
    const auto log=[](ggml_log_level level,const char * text,void *){if(level>=GGML_LOG_LEVEL_ERROR)std::fputs(text,stderr);};
    ggml_log_set(log,nullptr);llama_log_set(log,nullptr);
    ggml_backend_load_all_from_path(options.library_dir.c_str());llama_backend_init();
    bool gpu_available=false;
    for(size_t i=0;i<ggml_backend_dev_count();i++){
        const auto type=ggml_backend_dev_type(ggml_backend_dev_get(i));
        gpu_available|=type==GGML_BACKEND_DEVICE_TYPE_GPU||type==GGML_BACKEND_DEVICE_TYPE_IGPU;
    }
    if(options.gpu_layers!=0&&!gpu_available)throw std::runtime_error("GPU memory sizing requires an available GPU backend; refusing a CPU-only estimate");
    auto mparams=llama_model_default_params();
    mparams.no_alloc=true;mparams.load_mode=LLAMA_LOAD_MODE_NONE;
    mparams.n_gpu_layers=options.gpu_layers;mparams.split_mode=options.split_mode=="row"?LLAMA_SPLIT_MODE_ROW:options.split_mode=="layer"?LLAMA_SPLIT_MODE_LAYER:LLAMA_SPLIT_MODE_NONE;
    mparams.main_gpu=options.main_gpu;
    if(!options.tensor_split.empty()){
        if(options.tensor_split.size()>llama_max_devices())throw std::runtime_error("Too many tensor split entries");
        options.tensor_split.resize(llama_max_devices(),0);mparams.tensor_split=options.tensor_split.data();
    }
    mparams.load_mtp=false;
    Model baseline_model(llama_model_load_from_file(options.model.c_str(),mparams),llama_model_free);
    if(!baseline_model)throw std::runtime_error("Cannot inspect model metadata");
    const auto baseline=measure(baseline_model.get(),options,options.context,false);
    baseline_model.reset();
    mparams.load_mtp=true;
    Model mtp_model(llama_model_load_from_file(options.model.c_str(),mparams),llama_model_free);
    if(!mtp_model||llama_model_n_layer_nextn(mtp_model.get())<1)throw std::runtime_error("This GGUF has no supported embedded MTP head");
    const auto first_head=llama_model_n_layer(mtp_model.get());
    const auto last_head=first_head+llama_model_n_layer_nextn(mtp_model.get());
    const auto tensor_bytes=head_tensor_bytes(options.model,first_head,last_head);
    const auto full=measure(mtp_model.get(),options,options.context,true);
    auto chosen=full;uint32_t selected=options.context;
    if(!fits(full,baseline)) {
        uint32_t low=1,high=options.context/256,best=0;
        while(low<=high) {
            const auto middle=low+(high-low)/2;
            const auto candidate=measure(mtp_model.get(),options,middle*256,true);
            if(fits(candidate,baseline)){best=middle;chosen=candidate;low=middle+1;}
            else high=middle-1;
        }
        if(best==0)throw std::runtime_error("MTP cannot fit the original per-device memory budget even at 256 tokens");
        selected=best*256;
    }
    std::cout<<"{\"protocolVersion\":1,\"engineCommit\":\""<<MEMORY_PLAN_ENGINE_COMMIT
             <<"\",\"method\":\"llama.cpp-no-alloc\",\"baseContextTokens\":"<<options.context
             <<",\"contextTokens\":"<<selected<<",\"actualContextTokens\":"<<chosen.actual_context
             <<",\"tensorBytes\":"<<tensor_bytes
             <<",\"extraBytesAtFullContext\":"<<(sum(full.devices)-sum(baseline.devices))
             <<",\"draftTokens\":"<<options.drafts<<",\"baseline\":";
    print_devices(baseline.devices);std::cout<<",\"mtpAtFullContext\":";print_devices(full.devices);
    std::cout<<",\"mtpAtSelectedContext\":";print_devices(chosen.devices);
    std::cout<<",\"usage\":{\"baseline\":";print_usage(baseline);
    std::cout<<",\"full\":";print_usage(full);std::cout<<",\"selected\":";print_usage(chosen);std::cout<<"}}\n";
    return 0;
}
#ifdef _WIN32
int wmain(int argc,wchar_t ** argv) {
    std::vector<std::string> args;
    for(int i=1;i<argc;i++) {
        const int n=WideCharToMultiByte(CP_UTF8,0,argv[i],-1,nullptr,0,nullptr,nullptr);
        std::string text(n,'\0');WideCharToMultiByte(CP_UTF8,0,argv[i],-1,text.data(),n,nullptr,nullptr);text.pop_back();args.push_back(text);
    }
    try{return run(args);}catch(const std::exception & error){std::cerr<<error.what()<<'\n';return 1;}
}
#else
int main(int argc,char ** argv) {
    try{return run(std::vector<std::string>(argv+1,argv+argc));}catch(const std::exception & error){std::cerr<<error.what()<<'\n';return 1;}
}
#endif
