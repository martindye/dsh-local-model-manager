from pathlib import Path
import hashlib,json,os,re,subprocess,argparse,shutil

ROOT=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Build the no-allocation estimator against a matching Windows llama.cpp SDK.')
headers=parser.add_mutually_exclusive_group(required=True)
headers.add_argument('--source-dir',type=Path)
headers.add_argument('--sdk-include',type=Path)
parser.add_argument('--library-dir',type=Path,required=True)
parser.add_argument('--output-dir',type=Path,required=True)
parser.add_argument('--engine-commit',required=True)
options=parser.parse_args()
if not re.fullmatch('[0-9a-fA-F]{7,40}',options.engine_commit):raise SystemExit('Use the exact engine source commit hash')
BUILD=options.output_dir.resolve();BUILD.mkdir(parents=True,exist_ok=True)
ENGINE=options.library_dir.resolve()
vswhere=Path(os.environ.get('ProgramFiles(x86)',r'C:\Program Files (x86)'))/'Microsoft Visual Studio/Installer/vswhere.exe'
found=subprocess.run([str(vswhere),'-latest','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'],capture_output=True,text=True,check=True).stdout.strip()
if not found:raise SystemExit('An existing MSVC C++ toolchain is required; no software is installed automatically')
VS=Path(found)
include=BUILD/'include';include.mkdir(exist_ok=True)
if options.source_dir:
    paths=[options.source_dir/'include/llama.h',options.source_dir/'src/llama-ext.h',*(options.source_dir/'ggml/include').glob('*.h')]
else:paths=list(options.sdk_include.glob('*.h'))
for item in paths:
    target=include/item.name
    if item.resolve()!=target.resolve():shutil.copy2(item,target)
if not all((include/name).exists() for name in ['llama.h','llama-ext.h','ggml-backend.h','gguf.h']):raise SystemExit('Matching SDK headers are missing')

def run():
    capture=BUILD/'capture-env.cmd'
    capture.write_text('@echo off\ncall "'+str(VS/'Common7/Tools/VsDevCmd.bat')+'" -no_logo -arch=x64 -host_arch=x64 >nul\nif errorlevel 1 exit /b 1\nset\n')
    result=subprocess.run(['cmd.exe','/d','/c',str(capture)],capture_output=True,text=True,check=True)
    environment={**os.environ,**dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line and not line.startswith('='))}
    tools=next((VS/'VC/Tools/MSVC').glob('*/bin/Hostx64/x64'))
    libraries=[]
    for name in ['llama','ggml-base','ggml','ggml-cpu']:
        result=subprocess.run([str(tools/'dumpbin.exe'),'/exports',str(ENGINE/(name+'.dll'))],env=environment,capture_output=True,text=True,check=True)
        exports=re.findall(r'^\s+\d+\s+[0-9A-F]+\s+[0-9A-F]+\s+(\S+)',result.stdout,re.M)
        assert exports,name+' exports missing'
        definition=BUILD/(name+'.def');definition.write_text('LIBRARY '+name+'.dll\nEXPORTS\n'+'\n'.join(exports)+'\n')
        library=BUILD/(name+'.lib')
        subprocess.run([str(tools/'lib.exe'),'/nologo','/def:'+str(definition),'/machine:x64','/out:'+str(library)],env=environment,capture_output=True,check=True)
        libraries.append(str(library))
    output=BUILD/'llama-memory-plan.exe'
    args=[str(tools/'cl.exe'),'/nologo','/std:c++17','/O2','/EHsc','/MD','/DLLAMA_SHARED','/DGGML_SHARED','/DMEMORY_PLAN_ENGINE_COMMIT="'+options.engine_commit+'"','/I'+str(BUILD/'include'),str(ROOT/'memory-plan.cpp'),'/Fo'+str(BUILD/'memory-plan.obj'),'/Fe'+str(output),'/link',*libraries,'delayimp.lib',*[f'/DELAYLOAD:{name}.dll' for name in ['llama','ggml-base','ggml','ggml-cpu']]]
    result=subprocess.run(args,cwd=BUILD,env=environment,capture_output=True,text=True)
    (BUILD/'build.log').write_text(result.stdout+result.stderr)
    if result.returncode:raise RuntimeError(result.stdout+result.stderr)
    receipt={'engineCommit':options.engine_commit,'protocolVersion':1,'libraryHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in ENGINE.glob('*.dll')},'binarySha256':hashlib.sha256(output.read_bytes()).hexdigest()}
    Path(str(output)+'.engine.json').write_text(json.dumps(receipt,indent=2))
    print('Built the version-matched, no-allocation memory estimator.')

if __name__=='__main__':run()
