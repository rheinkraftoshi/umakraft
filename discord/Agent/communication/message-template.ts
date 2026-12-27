// Communication helpers — simple `{variable}` message templates.

export type TemplateVariables = Record<string, string | number | boolean | null | undefined>;

export function renderMessageTemplate(
  template: string,
  variables: TemplateVariables = {},
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (placeholder, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key)) return placeholder;
    const value = variables[key];
    return value == null ? '' : String(value);
  });
}

export const MESSAGE_TEMPLATES = {
  error: 'Something went wrong (｡•́︿•̀｡): {reason}',
  notFound: '{target} was not found.',
  success: '{message}',
} as const;

export function renderTemplate(
  name: keyof typeof MESSAGE_TEMPLATES,
  variables: TemplateVariables = {},
): string {
  return renderMessageTemplate(MESSAGE_TEMPLATES[name], variables);
}
