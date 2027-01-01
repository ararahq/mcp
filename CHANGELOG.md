# Changelog

## 7.1.1

- Updates dependencies (`axios` ^1.23.0 and development tools). No tool changes.

## 7.1.0

### Added

- Sales CRM tools for the AraraHQ team: `crm_list_accounts`, `crm_get_account`, `crm_set_next_steps` and `crm_log_activity`. Customers do not see them.

### Fixed

- Team changes are something only a signed-in person can do. With an API key, `invite_members`, `change_member_role`, `remove_member` and `revoke_invitation` answer `SIGN_IN_REQUIRED` instead of suggesting an `ADMIN` key, and their descriptions say so.
- `list_conversations` sends the filters the API accepts. The `handoff` value of `attention` is gone: the API has no such filter.
- `update_attendance_settings` keeps the settings you do not send, and `save_attendance_queue` keeps the members you do not send. Queue names take up to 60 characters.
- `schedule_reminders` works for a single appointment. `set_reminder_rules` asks for `kind`, `daysBefore`, `sendTime` and `templateName`.
- `request_new_number` returns the checkout link when the number has to be paid first.
- `create_api_key` takes the scopes `ADMIN`, `SEND` and `READ`; the `mode` option is gone, every key is live. `list_api_keys` shows the last four characters and permissions.
- `create_automation` offers only the triggers that still fire. Existing flows on the older ones can still be edited. Names take up to 120 characters.
- Messages waiting for balance or for the messaging limit are reported as not sent yet, and a canceled message ends the delivery panel.
- API errors keep their sentence in every body shape, and a long or hours-long send limit is no longer retried.

## 7.0.0

### Removed

- **Breaking:** the `manage_automation_hook` tool and the automation trigger URLs, including in `get_automation`. Existing automations are still listed.
- The `cart.abandoned` and `payment.failed` triggers are no longer offered when creating an automation.
- **Breaking:** the `abTest` option of `broadcast`. Reports of past campaigns are still readable.
