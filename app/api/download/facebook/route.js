import { createDownloadHandlers } from "../../../../lib/downloadRouteFactory";

export const runtime = "nodejs";

const handlers = createDownloadHandlers("facebook");

export const GET = handlers.GET;
export const POST = handlers.POST;
