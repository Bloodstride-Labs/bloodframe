# Read-only Bloodframe ABI pilot

See [issue #47](https://github.com/Bloodstride-Labs/bloodframe/issues/47). The pilot compares the current pull request base revision's checked-in Wasm against the module rebuilt from the proposed merge checkout. It checks **all public `bf_*` function exports**, permits additional exports, and fails with a nonzero exit status when an existing export is removed or its raw Wasm function signature changes.

The existing native, C ABI, bundled Wasm and behavior test workflows are unchanged. ABI comparison does not establish behavior, memory layout, pointer ownership, source-level signedness, or wrapper compatibility. The pilot does not instantiate the compared modules. It does not use secrets, write permissions, package publication, release jobs, or artifact uploads.

The workflow runs only on `pull_request`, with `contents: read`, checkout credentials not persisted, and exact action commits. Blood 0.0.25 and BloodKit 0.1.2 archives are checked against SHA-256 and SHA-512 respectively before extraction; Node is set to an exact version. The linker fallback uses the exact Ubuntu lld metapackage version from Bloodframe's successful Verify run 52237163676; APT checks package digests against signed Ubuntu indexes. The hosted operating system and its preinstalled tools remain runner-provided.

## Local reproduction

Fetch the public BloodKit package, then check the hash before extracting it:

```sh
dir=$(mktemp -d)
curl -fsSL -o "$dir/bloodkit.tgz" https://registry.npmjs.org/@viktosou/bloodkit/-/bloodkit-0.1.2.tgz
echo "ac66f4c06ca0d08adbdce4eff77410c54d0e71b105ee5d0567fd62d72cd4a567876f6d4137bda5e0b56a9f7a5acf296bb293e32f23dc46bca7a7bb22fd117d4f  $dir/bloodkit.tgz" | sha512sum -c -
tar -xzf "$dir/bloodkit.tgz" -C "$dir"
node tests/abi-pilot.mjs "$dir/package/src/cli.js" web/bloodframe.wasm web/bloodframe.wasm
```

To compare separate revisions, use the base Wasm from `git show BASE_SHA:web/bloodframe.wasm` as the second argument and the proposed rebuilt Wasm as the third. The test prints a JSON report with artifact sizes, hashes, exported signatures, fixture outcomes, and the actual comparison diagnostic.

The locally generated fixtures are copies of the validated baseline's binary. They modify only its export section: alias a function as an additional name, delete `bf_gather`, or redirect `bf_gather` to the existing differently shaped `bf_profile` function. They are never published or executed and are not upstream defects.

## Local evidence (2026-12-28)

Tested with Node 24.24.0 and the actual digest-verified npm tarball. Base repository commit `fe323c7a6d7f909b2025c73a9819e832907818d2` (the checked-in Wasm is byte-identical to the previously tested `34212da1b5117da3931ee7b3d9e80e990bbeb1ae` artifact), checked-in Wasm SHA-256 `d24d2e46712183ce8f86abee376797d5ec45db6112a333a8328f2c9ed8d0fa5a`, size 13,913 bytes. BloodKit parsed eight function exports: bf_csv_step, bf_gather, bf_group, bf_join, bf_order, bf_profile, bf_select, bf_window.

| Case | Compatible | Added | Removed | Changed | ABI exit |
| --- | --- | --- | --- | --- | --- |
| Current bundled module vs itself | yes | — | — | — | 0 |
| Add local fixture export | yes | bf_abi_pilot_fixture | — | — | 0 |
| Remove bf_gather | no | — | bf_gather | — | 1 |
| Change bf_gather | no | — | — | bf_gather | 1 |
| Current bundle vs real older PR #61 head | no | — | bf_csv_step, bf_join, bf_order | — | 1 |

The complete pilot script exited 0 for the unchanged candidate and 1 for the older candidate. Existing JS checks, demo, file workflow, motion and the new CSV workbench checks passed. The four fixture controls were rerun against the current bundled artifact and verified npm archive. With the digest-verified Blood compiler, source check and lint passed, and all 11 VM tests passed. The local environment lacks Clang and Wasm LLD, so native execution and rebuilding the candidate are not claimed locally; the pilot workflow performs the real build on the hosted runner. The existing [Verify run](https://github.com/Bloodstride-Labs/bloodframe/actions/runs/52237163676) for the original tested base passed. No new CI result is claimed before the pull request runs.
