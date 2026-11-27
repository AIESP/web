# Private research and full validation

The public AIESP core and six brand submodules contain the materials needed to serve the workbench. Website visitors and a local runtime checkout do not need the private research archive.

Full CI, Pages validation and the firmware watch also check retained historical receipts. Those workflows separately check out the private `AIESP/research-evidence` repository at `9ff82cb130ab75ff4301d8b8837e076eb69f29b9` into the ignored `archives/research-evidence/` directory before assembling `--profile full`. The public core does not register this repository as a submodule. Its manifest hash remains pinned in `config/material-workspace.json`.

Authorized maintainers configure `MATERIAL_ARCHIVE_DEPLOY_KEY` as a read-only deploy key on the private archive and a repository Actions secret on `AIESP/web`. The private checkout does not persist credentials. Without that secret, full jobs fail with an explicit prerequisite message; fork pull requests cannot run the full suite under their own credentials. A maintainer must review untrusted changes before authorizing a credential-bearing run.

For local full validation, restore the original private module from an authorized checkout or retained local backup to `archives/research-evidence/`, then run:

```sh
python3 tools/material-workspace.py assemble --profile full
python3 tools/material-workspace.py verify --profile full
node tools/check-evidence-privacy.mjs --material-manifest config/material-workspace.json docs/evidence 'docs/platform/evidence/seeed*'
```

Keep this directory and assembled evidence outside the public core index. Updating retained research requires a reviewed private commit, matching manifest pin and matching workflow checkout ref. Runtime-only release builds continue to use public materials with `--profile runtime`.
