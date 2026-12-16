export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Операцията не завърши. Опитай отново.';
}
