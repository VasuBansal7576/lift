import subprocess,sys,os,signal
p=subprocess.Popen(sys.argv[1:],start_new_session=True)
def stop(*_):
 try:os.killpg(p.pid,signal.SIGTERM)
 except ProcessLookupError:pass
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL)
 raise SystemExit(143)
signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
try:sys.exit(p.wait(timeout=840))
except subprocess.TimeoutExpired:
 print('S10 heavy job exceeded14min; stopping before15min slot limit.',file=sys.stderr);stop()
