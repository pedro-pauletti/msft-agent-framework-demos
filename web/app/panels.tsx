export async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  if (!response.ok) {
    const failure = response.headers.get("content-type")?.includes("application/json") ? await response.json() : undefined;
    throw new Error(typeof failure?.detail === "string" ? failure.detail : `Serviço indisponível (${response.status}).`);
  }
  return response.json();
}
