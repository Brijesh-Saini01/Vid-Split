import { createDownloadHandlers } from "../../../../lib/downloadRouteFactory";

export const runtime = "nodejs";

const handlers = createDownloadHandlers("youtube");

export const GET = handlers.GET;
export const POST = handlers.POST;
