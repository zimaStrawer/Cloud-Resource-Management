"""Deploy the private Worker with secrets from this Mac, never from the repository."""
from pathlib import Path
import json
import subprocess
import tempfile

home = Path.home() / 'Library/Application Support/GouxuCloud'
config = Path(__file__).resolve().parents[1] / 'edge/wrangler.jsonc'
with tempfile.NamedTemporaryFile(mode='w', suffix='.json', dir=home) as f:
    json.dump({'ADMIN_PASSWORD': (home / 'admin-password.txt').read_text().strip(),
               'CONNECTOR_TOKEN': (home / 'connector.token').read_text().strip()}, f)
    f.flush()
    subprocess.run(['npx','--yes','wrangler@4.141.0','deploy','--config',config,
                    '--secrets-file',f.name], check=True)
