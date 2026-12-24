import { createDownloadHandlers } from "../../../../lib/downloadRouteFactory";

export const runtime = "nodejs";

const handlers = createDownloadHandlers("instagram");

export const GET = handlers.GET;
export const POST = handlers.POST;
