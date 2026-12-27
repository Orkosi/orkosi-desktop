# Checking local subscription routes

This standalone main-process check applies to a subscription-only task. Desktop's normal readiness test checks sign-in. Usage reports describe earlier activity. Neither establishes how the next request will be billed. This module has no live runner, account access, IPC or launch side effects. Existing launches are unchanged.

## Owner checks

1. In the intended local tool profile, the owner can check `claude auth status` or `codex login status` privately. Keep the output local. If necessary the owner can choose their own first-party sign-in in a separate clean profile. Leave existing accounts and key configurations intact.
2. Check the actual seat, model allowance, paid credits, extra usage and workspace spending settings with the account owner. A zero balance or disabled auto-reload alone cannot prove a hard stop. If paid spillover cannot be ruled out, leave the task blocked.
3. Use only the original local CLI under the user's control. Do not collect sign-ins, proxy OAuth, route subscription credentials to a remote worker or automatically retry with another provider.

## Integration contract

Call `subscriptionPreflight(request, { run, verify })` from `src/main/subscription-preflight.js` immediately before each launch or resume. Only `allowed === true` permits that exact launch. Stop on errors or any changes and never cache a successful decision.

- Build the request in the main process from a trusted detected tool with an absolute path, an exact model, provider `openai` for `codex` or `anthropic` for `claude`, mode `local`, explicit `fallback: false`, and the complete list of names in the minimal child environment. Never send environment values to this check.
- Supply a private runner using the same fixed executable and environment as the intended launch in a clean working directory. Execute only the argument array from Desktop readiness with no shell, a bounded timeout and bounded output. Return code, stdout and stderr in memory. Do not log them. Unknown status formats block. The test fixtures are examples, not provider schema guarantees.
- The trusted verifier receives the frozen route and redacted authentication summary. It must independently establish current, enforceable controls for that same account, model, executable, effective configuration and environment. Return matching route fields, auth, an eligible plan, billing `included`, true `overridesDisabled`, `paidUsageDisabled` and `stopAtLimit`, and an expiry in Unix milliseconds. Prevent fallback models, metered credits, gateways, project overrides and alternative providers throughout execution. Never use renderer input, a checkbox, a CLI login message or historical quota as that proof.
- No verified live source of that guarantee is supplied here. Omit the verifier and the route stays blocked. Keep historical usage and actual charges separate. Never turn unknown cost into zero.

Run `node --test test/subscription-preflight.test.js` with Node. The tests use fake status results and isolated Node stand-ins only.

## Official references

- [Claude Code status command](https://code.claude.com/docs/en/cli-reference), [authentication](https://code.claude.com/docs/en/authentication), [plan usage and credits](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan) and [integration conditions](https://code.claude.com/docs/en/legal-and-compliance)
- [Codex login status](https://developers.openai.com/codex/cli/reference/) and [ChatGPT and Codex limits and credits](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)
