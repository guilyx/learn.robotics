import { json, route } from "@/lib/server/api";
import { qrStatus } from "@/lib/auth/qr";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await qrStatus()));
