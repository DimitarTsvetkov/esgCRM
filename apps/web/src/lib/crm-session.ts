import "server-only";
import { usesCrm } from "@esg/auth";
import { notFound } from "next/navigation";
import { partnerWorkspaces } from "./features";
import { getActiveMembership, getMemberships, getUser } from "./session";
import { createClient } from "./supabase/server";

/**
 * The signed-in user in a workspace with a CRM; SMEs get a 404 (their menu has no CRM), and so
 * does everyone while partner workspaces are switched off.
 */
export async function requireCrm() {
  if (!partnerWorkspaces()) notFound();
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  if (!usesCrm(active.organizationType)) notFound();
  return { user, active, org: active.organizationId, supabase: await createClient() };
}
