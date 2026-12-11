import React from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { readKioskKey } from "@/components/kiosk/kioskClient";
import { Lock, LogIn, LogOut, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * LoginGate
 * Wraps page content. The app is invite-only: without a verified staff
 * session the page never renders — a person who was not invited (or whose
 * access was revoked) sees the invitation wall instead of the app.
 *
 * Two exemptions stay usable on purpose:
 *  - the Time Clock page, which staff use without a personal sign-in
 *  - a shared kiosk device, authorized by its revocable device key
 */
export default function LoginGate({ children, exempt = false }) {
  const { currentUser, showLoginDialog, staffLinkError, inviteBlocked, logout } = useAuth();

  if (currentUser || exempt || readKioskKey()) return <>{children}</>;

  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="clay-card w-full max-w-md p-6 text-center">
        <div
          className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ background: "linear-gradient(135deg, #E0D4F7 0%, #D4E9F7 100%)" }}
        >
          <Lock className="h-7 w-7 text-purple-700" />
        </div>
        <h1 className="text-lg font-bold text-gray-800">Invite only</h1>
        <p className="mt-2 text-sm text-gray-600">
          Access to the Sign Shop Workflow requires an invitation from an owner or administrator.
        </p>

        {inviteBlocked ? (
          <>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                {staffLinkError || "The account you signed in with isn't linked to a staff invitation yet."}{" "}
                Ask an owner or administrator to send you an invitation, then sign in again.
              </span>
            </div>
            <Button variant="outline" onClick={logout} className="mt-4 w-full">
              <LogOut className="mr-2 h-4 w-4" /> Sign out and use a different account
            </Button>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-gray-500">
              Already invited? Sign in with the email address your invitation was sent to.
            </p>
            <Button
              onClick={showLoginDialog}
              className="mt-4 w-full bg-purple-600 text-white hover:bg-purple-700"
            >
              <LogIn className="mr-2 h-4 w-4" /> Sign in
            </Button>
          </>
        )}
      </div>
    </div>
  );
}