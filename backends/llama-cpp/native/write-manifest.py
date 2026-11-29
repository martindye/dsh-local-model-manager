from pathlib import Path
import argparse,hashlib,json,re
parser=argparse.ArgumentParser()
parser.add_argument('--binary',type=Path,required=True)
parser.add_argument('--library-dir',type=Path,required=True)
parser.add_argument('--engine-commit',required=True)
args=parser.parse_args()
if not re.fullmatch('[0-9a-fA-F]{7,40}',args.engine_commit):raise SystemExit('An exact engine commit is required')
libraries=[p for p in args.library_dir.iterdir() if p.is_file() and (p.suffix.lower() in ['.dll','.dylib'] or re.search(r'\.so(?:\..*)?$',p.name))]
if not libraries:raise SystemExit('No engine shared libraries found')
receipt={'protocolVersion':1,'engineCommit':args.engine_commit,'binarySha256':hashlib.sha256(args.binary.read_bytes()).hexdigest(),'libraryHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in libraries}}
Path(str(args.binary)+'.engine.json').write_text(json.dumps(receipt,indent=2)+'\n')
