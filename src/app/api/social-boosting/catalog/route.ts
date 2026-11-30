import { requireUser, routeError } from "@/lib/server/auth";
import { orcaConfig, listOrcaServices, retailPriceMinor } from "@/lib/server/orcasmm";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const config = orcaConfig();
    const services = await listOrcaServices();
    return Response.json({
      purchasesEnabled: config.purchasesEnabled && Boolean(config.usdNgnRate),
      pricingConfigured: Boolean(config.usdNgnRate),
      currency: "NGN",
      services: services.map((service) => ({ ...service, priceMinor: retailPriceMinor(service, service.min, config) })),
    });
  } catch (error) { return routeError(error); }
}
