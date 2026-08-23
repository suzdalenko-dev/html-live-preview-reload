# Security policy

## Supported versions

Security fixes are provided for the latest Marketplace release.

## Reporting a vulnerability

Please do not open a public issue for an unpatched vulnerability. Use GitHub's **Security** tab and choose **Report a vulnerability** to send a private report to the maintainer.

Include the affected version, operating system, reproduction steps, expected impact, and any suggested mitigation. You should receive an initial response within seven days.

## Preview trust model

The server binds to `127.0.0.1` and limits requests to its configured root, but previewed HTML and JavaScript are executable content. Open only workspaces and files you trust.
