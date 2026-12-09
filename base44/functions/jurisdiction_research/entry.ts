import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { normalizePermittingResearchInput } from '../../shared/permittingResearchInput.ts';
import { runJurisdictionResearch } from '../../shared/runJurisdictionResearch.ts';

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req));
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => null);
    let researchInput;
    try {
      researchInput = normalizePermittingResearchInput(body);
    } catch (validationError: any) {
      return Response.json({ error: validationError?.message || 'Invalid permitting research input' }, { status: 400 });
    }
    return Response.json(await runJurisdictionResearch(base44, user, { ...body, ...researchInput }));
  } catch (error: any) {
    console.error('jurisdiction_research error:', error?.message || error);
    if (error?.code === 'SOURCE_IDENTITY_REVIEW_REQUIRED') return Response.json({error:error.message,code:error.code},{status:409});
    return Response.json({ error: 'Jurisdiction research could not be completed safely' }, { status: 500 });
  }
});