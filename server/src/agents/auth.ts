// Agent SDK อ่าน credential จาก env var เอง (ไม่ต้องสร้าง client ส่งเข้าไปเหมือน raw SDK เดิม)
// ลำดับตาม docs/en/authentication: ANTHROPIC_AUTH_TOKEN > ANTHROPIC_API_KEY > apiKeyHelper > CLAUDE_CODE_OAUTH_TOKEN > subscription login
export function hasAgentCredential(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.CLAUDE_CODE_OAUTH_TOKEN);
}

export const MISSING_CREDENTIAL_MESSAGE =
  "ไม่พบ credential สำหรับเรียกโมเดล — ตั้งค่า ANTHROPIC_API_KEY หรือ CLAUDE_CODE_OAUTH_TOKEN ใน .env ก่อน";
