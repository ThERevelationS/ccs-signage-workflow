import { invokeDevin } from '../../shared/devinRelay.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { requireStaff } from '../../shared/staffAccess.ts';
import { normalizePermittingResearchInput } from '../../shared/permittingResearchInput.ts';
import { sanitizeJurisdictionResearch } from '../../shared/jurisdictionResearchSanitizer.ts';

/**
 * Wrapper function that calls the jurisdiction_research agent
 * Used by: JurisdictionFormDialog (create), refreshJurisdiction (refresh), batch operations
 * This allows agent prompt control from the dashboard while keeping backend integration simple
 */
Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req));
    const body = await req.json().catch(() => null);

    // This call runs a grounded web research pass, which spends the workspace's
    // AI credits. Anyone can create an account in this app, so being signed in
    // is not enough: only staff invited to the business (or an app admin) may
    // start one.
    try {
      await requireStaff(base44, body?.session_token);
    } catch (authError: any) {
      const status = Number(authError?.status) || 401;
      return Response.json({ error: authError?.message || 'Sign in with your staff account to run jurisdiction research.' }, { status });
    }

    let researchInput;
    try {
      researchInput = normalizePermittingResearchInput(body);
    } catch (validationError) {
      return Response.json({ error: validationError?.message || 'Invalid permitting research input' }, { status: 400 });
    }
    const { jurisdictionName, jurisdictionState, jurisdictionType, includeParentCounty } = researchInput;

    // For now, fallback to direct LLM call since agent API may have timing issues
    // The agent prompt instructions are documented in agents/jurisdiction_research_agent.jsonc
    
    const researchPrompt = `You are a specialized jurisdiction research assistant for sign permit information.

JURISDICTION: ${jurisdictionName} ${jurisdictionType}, ${jurisdictionState}

CRITICAL RESEARCH RULES:
1. ONLY use official government sources (city/county/state websites)
2. DO NOT fabricate, guess, or hallucinate URLs
3. If information cannot be verified, return null for that field instead of placeholder text
4. Cross-reference information when possible
5. Prioritize official ordinances and zoning codes

RESEARCH OBJECTIVES:
- Official website URL (verify it's real and current)
- Permitting/zoning department URL
- Sign permit requirements (area, height, setback, illumination, electronic signs, fees, processing time)
- Regulatory documents (ordinances, zoning codes, applications, fee schedules)
- Contact information from official sources
- Property lookup database URL (CAGIS or equivalent)
${includeParentCounty && jurisdictionType !== 'county' ? `- Parent county information and documents (identify local vs. county rules)` : ''}

Return ONLY valid JSON with these fields (use null for unfound data):
{
  "website_url": null,
  "permitting_url": null,
  "cagis_database_url": null,
  "ai_summary": null,
  "contact_info": { "department": null, "phone": null, "email": null, "address": null },
  "permit_requirements": { "requires_permit": null, "max_sign_area_sqft": null, "max_height_ft": null, "setback_requirements": null, "illumination_allowed": null, "electronic_signs_allowed": null, "fee_range": null, "processing_time": null },
  "documents": [],
  "sqft_width_height_rules": null,
  "height_allowances": null,
  "setback_rules": null,
  "lighting_allowances": null
  ${includeParentCounty && jurisdictionType !== 'county' ? `,
  "parent_county": { "name": null, "website_url": null, "permitting_url": null, "contact_info": {}, "documents": [] }` : ''}
}`;

    const result = await invokeDevin('callJurisdictionAgent', {
      jurisdiction: { name: jurisdictionName, state: jurisdictionState, type: jurisdictionType },
      prompt: researchPrompt,
      add_context_from_internet: true,
      response_json_schema: {
        type: "object",
        properties: {
          website_url: { type: ["string", "null"] },
          permitting_url: { type: ["string", "null"] },
          cagis_database_url: { type: ["string", "null"] },
          ai_summary: { type: ["string", "null"] },
          contact_info: { type: "object" },
          permit_requirements: { type: "object" },
          documents: { type: "array" },
          parent_county: { type: ["object", "null"] },
          sqft_width_height_rules: { type: ["string", "null"] },
          height_allowances: { type: ["string", "null"] },
          setback_rules: { type: ["string", "null"] },
          lighting_allowances: { type: ["string", "null"] }
        }
      }
    });

    const researchData = sanitizeJurisdictionResearch(typeof result === 'string' ? JSON.parse(result) : result);
    
    if (!researchData) {
      return Response.json({ error: 'Failed to parse research results' }, { status: 400 });
    }

    return Response.json({ 
      success: true,
      data: researchData,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('callJurisdictionAgent error:', error?.message || error);
    return Response.json({ error: 'Jurisdiction research could not be completed safely' }, { status: 500 });
  }
});