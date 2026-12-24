"""Install the isolated demonstration service for the current macOS user."""
import os
from pathlib import Path
import plistlib
import secrets
import shutil
import subprocess
import time

os.umask(0o077)
backend = Path(__file__).resolve().parents[2] / 'backend'
home = Path.home() / 'Library/Application Support/GouxuCloud'
agents = Path.home() / 'Library/LaunchAgents'
domain = f'gui/{os.getuid()}'
node = shutil.which('node')
if not node:
    raise SystemExit('需要 Node.js 22 或更高版本')
home.mkdir(exist_ok=True, parents=True)
home.chmod(0o700)
agents.mkdir(exist_ok=True)
subprocess.run(['make', '-C', backend], check=True)
for name in ['admin-password.txt', 'origin-password.txt', 'connector.token']:
    path = home / name
    if not path.exists():
        with path.open('x') as f:
            f.write(secrets.token_urlsafe(24) + '\n')
    path.chmod(0o600)

# Avoid running binaries from Documents at login, and keep local development data separate.
shutil.copy2(backend / 'build/cloud-api', home / 'cloud-api.new')
os.replace(home / 'cloud-api.new', home / 'cloud-api')
shutil.copytree(backend / 'seed', home / 'seed', dirs_exist_ok=True)
for name in ['connector.js', 'package.json', 'package-lock.json']:
    shutil.copy2(Path(__file__).with_name(name), home / name)
subprocess.run(['npm','ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'], cwd=home, check=True)


def install(name, command, env):
    label = 'com.gouxu.cloud.' + name
    plist = agents / (label + '.plist')
    config = dict(Label=label, ProgramArguments=command, WorkingDirectory=str(home),
                  EnvironmentVariables=env, KeepAlive=True, RunAtLoad=True,
                  ThrottleInterval=12, StandardErrorPath=str(home / (name + '.log')))
    with plist.open('wb') as f:
        plistlib.dump(config, f)
    subprocess.run(['launchctl', 'bootout', domain + '/' + label], stderr=subprocess.DEVNULL)
    for _ in range(12):
        if subprocess.run(['launchctl','bootstrap',domain,plist],stderr=subprocess.DEVNULL).returncode == 0:
            return
        time.sleep(1)
    raise SystemExit(f'无法加载 {label}')


install('api', ['/bin/sh', '-ec', 'export CRM_ADMIN_PASSWORD="$(cat origin-password.txt)"; exec ./cloud-api'],
        dict(CRM_PORT='18746', CRM_SECURE_COOKIE='1', CRM_DATA_DIR=str(home / 'data'),
             CRM_SEED_EXAMPLES='1', CRM_LOCAL_DEMO_PASSWORD=''))
install('connector', [node, 'connector.js'], {})
