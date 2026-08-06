// ไคลเอนต์ SSE ของ POST /api/message ตาม docs/03_PROTOCOL_WORKFLOW.md §8
// ใช้ fetch + ReadableStream แทน EventSource เพราะ EventSource ไม่รองรับ POST body

export type ChatEventType = "route" | "status" | "delta" | "tool" | "flag" | "usage" | "done" | "error";

export interface ChatEvent {
  type: ChatEventType;
  data: unknown;
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://127.0.0.1:8787";

export async function sendMessage(
  text: string,
  agentHint: string | undefined,
  onEvent: (event: ChatEvent) => void,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, agent_hint: agentHint }),
  });

  if (!response.body) {
    onEvent({ type: "error", data: { message: "เซิร์ฟเวอร์ไม่ส่งข้อมูลกลับมา", recoverable: true } });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      const parsed = parseFrame(frame);
      if (parsed) onEvent(parsed);
    }
  }
}

function parseFrame(frame: string): ChatEvent | undefined {
  let eventType: ChatEventType | undefined;
  let dataLine = "";
  for (const line of frame.split("\n")) {
    if (line.startsWith("event:")) eventType = line.slice(6).trim() as ChatEventType;
    else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
  }
  if (!eventType || !dataLine) return undefined;
  try {
    return { type: eventType, data: JSON.parse(dataLine) };
  } catch {
    return undefined;
  }
}
