#!/usr/bin/env python3
"""Run one bounded S11 heavy job under the shared Mac slot protocol."""
import datetime, os, pathlib, signal, subprocess, sys, time
ops = pathlib.Path(os.environ.get('LIFT_OPS', str(pathlib.Path.home() / 'Desktop/lift-ops')))
subprocess.run(['uptime'], check=True)
slots = ops / 'heavy-slots'
slots.mkdir(parents=True, exist_ok=True)
slot = None
wait_deadline = time.monotonic() + 10*60
while slot is None:
    if os.getloadavg()[0] <= 8:
        for i in range(1, 4):
            candidate = slots / f'slot{i}'
            try:
                candidate.mkdir()
                slot = candidate
                break
            except FileExistsError:
                continue
    if slot is None:
        if time.monotonic() >= wait_deadline:
            sys.exit('No heavy slot/load budget after ten minutes; retry after light work.')
        print('S11 waiting for a heavy slot and load <=8; doing no heavy work.', flush=True)
        time.sleep(30)
child = None
def stop(*_):
    if child and child.poll() is None:
        os.killpg(child.pid, signal.SIGTERM)
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait()
try:
    (slot / 'owner.txt').write_text(f'S11 pid={os.getpid()} started={datetime.datetime.now().isoformat()}\n')
    if os.getloadavg()[0] > 8:
        sys.exit('Load rose above 8 after taking slot; released without starting.')
    if len(sys.argv) < 2:
        sys.exit('Usage: heavy.py <command> [args...]')
    signal.signal(signal.SIGTERM, lambda *_: (stop(), sys.exit(143)))
    signal.signal(signal.SIGINT, lambda *_: (stop(), sys.exit(130)))
    child = subprocess.Popen(['nice', '-n', '15', *sys.argv[1:]], start_new_session=True)
    try:
        code = child.wait(timeout=14*60)
    except subprocess.TimeoutExpired:
        stop()
        code = 124
    sys.exit(code)
finally:
    stop()
    (slot / 'owner.txt').unlink(missing_ok=True)
    slot.rmdir()
