export function toolResult(value, isError = false) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], isError };
}

export function toolFailure(message) {
  return toolResult(message, true);
}
