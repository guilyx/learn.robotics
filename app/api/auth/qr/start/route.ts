import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { startQr } from "@/lib/auth/qr";

export const POST = route(async () => {
  await assertSameOrigin();
  return json(await startQr());
});
