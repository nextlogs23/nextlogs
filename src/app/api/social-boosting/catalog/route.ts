import { requireUser, routeError } from "@/lib/server/auth";
import { rssConfig, listRssServices, retailPriceMinor } from "@/lib/server/really-simple-social";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const config = rssConfig();
    const services = await listRssServices();
    return Response.json({
      purchasesEnabled: config.purchasesEnabled && Boolean(config.usdNgnRate),
      pricingConfigured: Boolean(config.usdNgnRate),
      currency: "NGN",
      services: services.map((service) => ({ ...service, priceMinor: retailPriceMinor(service, service.min, config) })),
    });
  } catch (error) { return routeError(error); }
}
