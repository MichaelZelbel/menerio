import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { showToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Loader2, CheckCircle2, ExternalLink, Copy, MessageSquare } from "lucide-react";
import { copyToClipboard, COPY_FAILED_MESSAGE } from "@/lib/clipboard";

async function sha256Hex(value: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function SlackIntegration() {
  const { user } = useAuth();
  const [botToken, setBotToken] = useState("");
  const [channelId, setChannelId] = useState("");
  const [signingSecret, setSigningSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connected, setConnected] = useState(false);
  const [appId, setAppId] = useState<string | null>(null);

  const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID || "tjeapelvjlmbxafsmjef";
  // Slack's Event Subscriptions call this URL without a user session. It must
  // be ingest-thought (answers the url_verification challenge and checks the
  // Slack signature); slack-capture requires a signed-in user's token, so
  // Slack's verification against it always failed. `app` names this person's
  // own connection: without it the function reads the values of one fixed
  // account, and nothing saved here was ever used (until 2026-12-30).
  const captureUrl = connected && appId
    ? `https://${projectRef}.supabase.co/functions/v1/ingest-thought?app=${appId}`
    : null;

  // Load existing config. Keyed on the id, not the user object: a new object
  // for the same account (a token refresh on returning to the tab) must not
  // reload the form over what the person has typed.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    (async () => {
      const { data, error } = await supabase
        .from("connected_apps" as any)
        .select("id, permissions")
        .eq("user_id", userId)
        .eq("app_name", "slack")
        .maybeSingle();
      if (error) {
        // An empty form here would read as "not connected", and saving it would
        // try to create a second Slack connection.
        showToast.error("Failed to load Slack settings");
      } else if (data) {
        const d = data as any;
        const perms = d.permissions as Record<string, unknown> | null;
        setAppId(d.id);
        setBotToken((perms?.bot_token as string) || "");
        setChannelId((perms?.channel_id as string) || "");
        setSigningSecret((perms?.signing_secret as string) || "");
        setConnected(!!(perms?.bot_token && perms?.channel_id && perms?.signing_secret));
      }
      setLoading(false);
    })();
  }, [userId]);

  const handleSave = async () => {
    if (!user) return;
    // One missing value and no message arrives: say so instead of "Connected".
    const complete = !!(botToken.trim() && channelId.trim() && signingSecret.trim());
    if (!complete) {
      showToast.error("Slack needs all three: the bot token, the signing secret and the channel ID");
      return;
    }
    setSaving(true);
    try {
      const permissions = {
        bot_token: botToken.trim(),
        channel_id: channelId.trim(),
        signing_secret: signingSecret.trim(),
        can_push_notes: true,
        can_receive_patches: false,
      };

      if (appId) {
        const { error } = await supabase
          .from("connected_apps" as any)
          .update({ permissions, is_active: true })
          .eq("id", appId);
        if (error) throw error;
      } else {
        const apiKey = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
        const keyPrefix = apiKey.slice(0, 12);
        const { data, error } = await supabase
          .from("connected_apps" as any)
          .insert({
            user_id: user.id,
            app_name: "slack",
            display_name: "Slack",
            key_prefix: keyPrefix,
            key_hash: await sha256Hex(apiKey),
            permissions,
          })
          .select("id")
          .single();
        if (error) throw error;
        if (data) setAppId((data as any).id);
      }
      setConnected(true);
      showToast.success("Slack integration saved");
    } catch {
      showToast.error("Failed to save Slack settings");
    } finally {
      setSaving(false);
    }
  };

  // This used to post a test message to slack.com straight from the browser.
  // The Authorization header and JSON body make the browser ask Slack first
  // (a CORS preflight), which Slack's Web API does not answer, so the button
  // reported "Failed to reach Slack API" whatever the token. Say so instead.
  const handleTest = () => {
    showToast.info(
      "Slack does not let a web page send a test message. After saving, post a message in the capture channel and check that it arrives as a note.",
    );
  };

  const handleDisconnect = async () => {
    if (!appId) return;
    const { error } = await supabase
      .from("connected_apps" as any)
      .update({ is_active: false, permissions: {} })
      .eq("id", appId);
    if (error) {
      showToast.error("Failed to disconnect Slack");
      return;
    }
    setBotToken("");
    setChannelId("");
    setSigningSecret("");
    setConnected(false);
    showToast.success("Slack disconnected");
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#4A154B]">
              <MessageSquare className="h-5 w-5 text-white" />
            </div>
            <div>
              <CardTitle className="text-base">Slack Capture</CardTitle>
              <CardDescription>Auto-capture thoughts from a Slack channel</CardDescription>
            </div>
          </div>
          {connected && (
            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
              <CheckCircle2 className="h-3 w-3 mr-1" /> Connected
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Setup guide */}
        <Accordion type="single" collapsible>
          <AccordionItem value="setup">
            <AccordionTrigger className="text-sm">Setup Guide</AccordionTrigger>
            <AccordionContent className="space-y-3 text-sm text-muted-foreground">
              <ol className="list-decimal list-inside space-y-2">
                <li>
                  Go to{" "}
                  <a href="https://api.slack.com/apps" target="_blank" rel="noopener" className="text-primary hover:underline inline-flex items-center gap-0.5">
                    api.slack.com/apps <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  → <strong>Create New App</strong> → From Scratch
                </li>
                <li>
                  Go to <strong>OAuth & Permissions</strong> → Add Bot Token Scopes:
                  <div className="flex gap-1 mt-1 flex-wrap">
                    <Badge variant="secondary" className="text-[10px]">chat:write</Badge>
                    <Badge variant="secondary" className="text-[10px]">channels:history</Badge>
                    <Badge variant="secondary" className="text-[10px]">groups:history</Badge>
                  </div>
                </li>
                <li>
                  <strong>Install to Workspace</strong> and copy the <strong>Bot User OAuth Token</strong>
                </li>
                <li>
                  Go to <strong>Basic Information</strong> → App Credentials and copy the <strong>Signing Secret</strong>. It is how Menerio knows that a message really comes from your Slack app
                </li>
                <li>
                  Get the <strong>Channel ID</strong>: right-click on the channel → "View channel details" → copy the ID at the bottom
                </li>
                <li>
                  Enter the three values below and press <strong>Save</strong>
                </li>
                <li>
                  Go to <strong>Event Subscriptions</strong> → Enable Events → Set Request URL:
                  {captureUrl ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <code className="text-[10px] bg-muted px-2 py-1 rounded break-all">{captureUrl}</code>
                      <Button aria-label="Copy URL"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 shrink-0"
                        onClick={async () => {
                          if (await copyToClipboard(captureUrl)) showToast.success("URL copied");
                          else showToast.error(COPY_FAILED_MESSAGE);
                        }}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs">Your own address appears here after you save.</p>
                  )}
                </li>
                <li>
                  Under <strong>Subscribe to bot events</strong>, add:
                  <div className="flex gap-1 mt-1 flex-wrap">
                    <Badge variant="secondary" className="text-[10px]">message.channels</Badge>
                    <Badge variant="secondary" className="text-[10px]">message.groups</Badge>
                  </div>
                </li>
                <li>
                  Invite the bot to the channel: type <code className="text-[10px] bg-muted px-1 rounded">/invite</code> and the name of your app there
                </li>
              </ol>
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        <Separator />

        {/* Config fields */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="slack-token" className="text-xs">Bot User OAuth Token</Label>
            <Input
              id="slack-token"
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder="xoxb-..."
              className="font-mono text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="slack-signing-secret" className="text-xs">Signing Secret</Label>
            <Input
              id="slack-signing-secret"
              type="password"
              value={signingSecret}
              onChange={(e) => setSigningSecret(e.target.value)}
              className="font-mono text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="slack-channel" className="text-xs">Capture Channel ID</Label>
            <Input
              id="slack-channel"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="C0123456789"
              className="font-mono text-sm"
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button onClick={handleSave} disabled={saving} size="sm">
            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Save
          </Button>
          <Button variant="outline" size="sm" onClick={handleTest} disabled={!botToken.trim()}>
            Test Connection
          </Button>
          {connected && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                  Disconnect
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Disconnect Slack?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Messages in the channel stop being captured, and the saved bot token and channel ID are erased.
                    To reconnect you will need to paste them again.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDisconnect}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Disconnect
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
