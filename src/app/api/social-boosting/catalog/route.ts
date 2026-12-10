import { requireUser, routeError } from "@/lib/server/auth";
import { owletConfig, listOwletServices, retailPriceMinor } from "@/lib/server/owlet";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const config = owletConfig();
    const services = await listOwletServices();
    return Response.json({
      purchasesEnabled: config.purchasesEnabled && Boolean(config.usdNgnRate),
      pricingConfigured: Boolean(config.usdNgnRate),
      currency: "NGN",
      services: services.map((service) => ({ ...service, priceMinor: retailPriceMinor(service, service.min, config) })),
    });
  } catch (error) { return routeError(error); }
}
