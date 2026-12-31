# Changelog

## Unreleased

### Added

- Sales CRM tools for the AraraHQ team: `crm_list_accounts`, `crm_get_account`, `crm_set_next_steps` and `crm_log_activity`. Customers do not see them.

## 7.0.0

### Removed

- **Breaking:** the `manage_automation_hook` tool and the automation trigger URLs, including in `get_automation`. Existing automations are still listed.
- The `cart.abandoned` and `payment.failed` triggers are no longer offered when creating an automation.
- **Breaking:** the `abTest` option of `broadcast`. Reports of past campaigns are still readable.
