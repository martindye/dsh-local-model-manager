# Public npm release

The first public package identities are `@martindye/dsh-local-model-manager@0.5.0` and `@martindye/dsh-model-backend-llama-cpp@0.1.0`. The author account was checked with `npm whoami`; neither target package was visible on the public registry during preparation on 7 November 2026. Availability and permissions are checked again by npm at actual publication.

Both packages explicitly set `publishConfig.access: public` and registry `https://registry.npmjs.org/`. Runtime/peer dependencies use registry version ranges. The manager's local backend development dependency is for the source checkout only; it is not a runtime dependency and is not bundled into its public tarball. The backend declares the manager as an optional compatibility peer, allowing independent installation while documenting the supported protocol consumer.

The required host is a compatible DeepSeek Harness build providing the shared LLM stream, attachment, session image-offload projection and settings APIs. Structural integration was tested against DSH 0.1.7-rc.2, source revision 477b4f4205. Node compatibility follows that host: `^22.19.0 || >=24.0.0`. Native Sharp conversion was tested on the current Windows installation; other OS/accelerator combinations need validation.

## Installing after publication

Use DSH's plugin manager to install `@martindye/dsh-local-model-manager`, and additionally `@martindye/dsh-model-backend-llama-cpp` when using llama.cpp. Enable the appropriate bundle entries, select the backend, and configure your executable/scripts and model/context profile in Model options. The backend package supplies capabilities; it does not download a model, choose weights, install CUDA or run a server by itself.

An existing local `@martin/...` installation is a separate package identity. Migrate only at a fully idle point: preserve configuration, replace the old manager/backend entries with the public package names, and update any paths into old package directories. Keep the stable entry IDs `local-model-manager` and `model-backend-llama-cpp` where appropriate. Do not run both old and new manager instances on the same port or register duplicate backend IDs. Saved DSH image-offload decisions remain session events and do not depend on the npm scope. The preparation process does not rename or modify a running local installation.

## Maintainer release

From each source package, run `npm test`, `npm run release:check`, `npm pack --dry-run`, then `npm publish --dry-run --access public`. `prepublishOnly` also runs the release metadata/syntax check. Package allowlists exclude tests, local dependencies, credentials, logs, prior archives and installation-specific benchmark records.

Publish only the reviewed final tarballs, with explicit authorization. From a directory containing the final archives, the publication commands are:

```sh
npm publish ./martindye-dsh-local-model-manager-0.5.0.tgz --access public --registry https://registry.npmjs.org/
npm publish ./martindye-dsh-model-backend-llama-cpp-0.1.0.tgz --access public --registry https://registry.npmjs.org/
```

These commands are documentation, not actions performed during preparation. Actual publication needs the account's normal npm authentication/2FA flow. No credentials are included in either archive, and no authentication or account-security settings were changed. No automated publishing workflow was enabled. Review the source repository changes and release tags before publication if repository links/provenance should identify the exact published source.

References: [scoped public packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/), [publish dry runs and package contents](https://docs.npmjs.com/cli/v11/commands/npm-publish/), [optional peer dependencies](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#peerdependenciesmeta), [publishing authentication requirements](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/).
