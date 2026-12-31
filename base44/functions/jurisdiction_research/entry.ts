import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { requireStaff } from '../../shared/staffAccess.ts';
import { hasInternalFunctionCapability } from '../../shared/internalFunctionCapability.ts';
import { normalizePermittingResearchInput } from '../../shared/permittingResearchInput.ts';
import { runJurisdictionResearch } from '../../shared/runJurisdictionResearch.ts';

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req));
    const body = await req.json().catch(() => null);

    // This call runs a grounded web research pass, which spends the workspace's
    // AI credits. Being signed in is not enough: anyone can register an account
    // in this app. Only staff invited to the business, an app admin, or an
    // internal service-role invoke carrying the backend capability token may
    // start one.
    let user: any;
    if (hasInternalFunctionCapability(body)) {
      user = await base44.auth.me().catch(() => null) || { id: '', email: '', role: 'admin' };
    } else {
      try {
        user = await requireStaff(base44, body?.session_token);
      } catch (authError: any) {
        return Response.json(
          { error: authError?.message || 'Sign in with your staff account to run jurisdiction research.' },
          { status: Number(authError?.status) || 401 },
        );
      }
    }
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