/**
 * Erro vindo do main chega embrulhado ("Error invoking remote method ...: Error: X").
 * Mostrar só a última mensagem — é a que o handler escreveu para o usuário.
 */
export function ipcMessage(err: unknown, fallback = "Algo deu errado."): string {
  const raw = err instanceof Error ? err.message : String(err);
  const tail = raw.split("Error: ").pop()?.trim();
  return tail || fallback;
}
