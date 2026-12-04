/**
 * Human-readable titles for every tool, including ones the public connector hides.
 * Directories read `title` on the tool and `annotations.title`.
 */
export const TOOL_TITLES = {
  whoami: "Who is signed in",
  send_whatsapp: "Send a WhatsApp message",
  broadcast: "Send a WhatsApp campaign",
  campaign_report: "Campaign report",
  check_status: "Check delivery or window",
  create_template: "Submit a message template",
  save_contacts: "Save contacts",
  opt_out: "Record an opt-out",
  read_conversation: "Read a conversation",
  list_automations: "List automations",
  get_automation: "Get an automation",
  list_automation_templates: "List automation templates",
  create_automation: "Create an automation",
  update_automation: "Update an automation",
  set_automation_active: "Turn an automation on or off",
  delete_automation: "Delete an automation",
  list_automation_runs: "List automation runs",
  manage_automation_hook: "Manage an automation trigger",
  create_api_key: "Create an API key",
  list_api_keys: "List API keys",
  revoke_api_key: "Revoke an API key",
  list_templates: "List templates",
  delete_template: "Delete a template",
  template_health: "Template health",
  list_failures: "List send failures",
  get_balance: "Wallet balance",
  add_credit: "Add wallet credit",
  remove_credit: "Remove wallet credit",
  list_transactions: "List wallet transactions",
} as const;

export const titleFor = (name: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(TOOL_TITLES, name)
    ? TOOL_TITLES[name as keyof typeof TOOL_TITLES]
    : undefined;
