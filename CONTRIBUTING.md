# Contributing

Start with the [starter queue](https://github.com/Bloodstride-Labs/bloodframe/labels/good%20first%20issue). Read the issue and check the comments before claiming it. Ask for help in Discussions. Fork main and submit a focused pull request.

Use the [build guide](README.md#build-from-source) for native changes. Keep the computation in Blood. Add a native test and an independent reference case for each new operation. Rebuild the module and header, then run `node tests/check.mjs`. Browser changes can use the bundled module. Serve the web folder and check keyboard controls and narrow displays.

Document ownership, nulls, output ordering, overflow behavior and failure cases for public APIs. Include exact commands and results in your PR. Use synthetic data for reproductions and keep sensitive reports private.

## Pull request requirements

Use the [PR template](.github/pull_request_template.md) and include verification results. All authors except harshitgupta31415 must declare AI use. If assisted, list the model names on a separate `Model:` line, describe their role and explain how you checked the result. Read the [submission rules](AGENTS.md#pull-requests).

If you find this project useful, please [follow Bloodstride Labs](https://github.com/Bloodstride-Labs) and [star this repository](https://github.com/Bloodstride-Labs/bloodframe). Both are optional and have no effect on PR reviews.
