import { Lock } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import { api } from "wasp/client/api";
import {
  getBackups,
  getConnections,
  makeBackup,
  restoreBackup,
  saveResendKey,
  saveSender,
  saveStripeKey,
  saveStripeWebhookSecret,
  sendTestEmail,
  useQuery,
} from "wasp/client/operations";
import { Link, routes } from "wasp/client/router";
import { Navigate } from "react-router";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { bigInputClass } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { isOwner } from "../shared/roles";
import { errorCode, IdentityPanel, useUnlocked } from "./IdentityPanel";

type Msg = { ok: boolean; text: string } | null;

/** /admin/system — connections (API keys) and backups. System administrators only. */
export function SystemPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  if (!isOwner(user)) return <Navigate to={routes.AdminRoute.to} replace />;
  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.system.title")} />
      <div className="flex max-w-3xl flex-col gap-10">
        <header>
          <p className="text-lg">{t("office.system.intro")}</p>
          <p className="mt-2 text-lg">
            <Link
              to={routes.AdminRolesRoute.to}
              className="font-semibold underline"
            >
              {t("office.roles.title")} →
            </Link>
          </p>
        </header>
        <IdentityPanel />
        <Connections />
        <Backups />
      </div>
    </DefaultLayout>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p
      role={msg.ok ? "status" : "alert"}
      className={
        msg.ok
          ? "text-lg font-medium text-green-800"
          : "text-destructive text-lg font-medium"
      }
    >
      {msg.text}
    </p>
  );
}

/** One secret input with a save button; the value is never shown again. */
function KeyForm({
  id,
  label,
  button,
  disabled,
  onSave,
}: {
  id: string;
  label: string;
  button: string;
  disabled: boolean;
  onSave: (value: string) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSave(value.trim());
          setValue("");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor={id} className="text-lg font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap gap-3">
        <input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          className={bigInputClass + " max-w-xl font-mono"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={disabled}
        />
        <Button
          type="submit"
          className="h-14 px-6 text-lg"
          disabled={disabled || busy || !value.trim()}
        >
          {button}
        </Button>
      </div>
    </form>
  );
}

function useIdentityError() {
  const { t } = useTranslation();
  const { refetch } = useUnlocked();
  return (err: unknown, fallback: string): Msg => {
    const code = errorCode(err);
    if (code === "IDENTITY_REQUIRED" || code === "APP_REQUIRED") {
      refetch();
      return { ok: false, text: t("office.identity.required") };
    }
    return { ok: false, text: fallback };
  };
}

function Connections() {
  const { t } = useTranslation();
  const { data: c } = useQuery(getConnections);
  const { unlocked } = useUnlocked();
  const identityError = useIdentityError();
  const [stripeMsg, setStripeMsg] = useState<Msg>(null);
  const [webhookHelp, setWebhookHelp] = useState(false);
  const [resendMsg, setResendMsg] = useState<Msg>(null);
  const [senderMsg, setSenderMsg] = useState<Msg>(null);
  const [testMsg, setTestMsg] = useState<Msg>(null);
  const [sender, setSender] = useState<{
    address: string;
    name: string;
  } | null>(null);
  if (!c) return null;
  const source = (s: string | null) =>
    s === "website"
      ? t("office.system.fromWebsite")
      : t("office.system.fromServer");
  const form = sender ?? c.sender;

  return (
    <>
      {c.unreadable.length > 0 && (
        <p role="alert" className="text-destructive text-lg font-medium">
          {t("office.system.unreadable", { keys: c.unreadable.join(", ") })}
        </p>
      )}

      <Section title={t("office.system.stripe.title")}>
        <p className="text-lg">{t("office.system.stripe.intro")}</p>
        <ul className="flex flex-col gap-1 text-lg">
          {c.stripe.source ? (
            <>
              <li>
                {t("office.system.stripe.status", {
                  last4: c.stripe.last4,
                  source: source(c.stripe.source),
                })}
              </li>
              <li
                className={
                  c.stripe.live
                    ? "font-semibold text-green-800"
                    : "font-semibold text-amber-800"
                }
              >
                {c.stripe.live
                  ? t("office.system.stripe.live")
                  : t("office.system.stripe.test")}
              </li>
              <li
                className={
                  c.stripe.webhookSet
                    ? "text-green-800"
                    : "text-destructive font-semibold"
                }
              >
                {c.stripe.webhookSet
                  ? "✓ " + t("office.system.stripe.webhookOk")
                  : t("office.system.stripe.webhookMissing")}
              </li>
            </>
          ) : (
            <li className="text-destructive font-semibold">
              {t("office.system.notSet")}
            </li>
          )}
        </ul>
        <KeyForm
          id="stripe-key"
          label={t("office.system.stripe.newKey")}
          button={t("office.system.stripe.save")}
          disabled={!unlocked}
          onSave={async (key) => {
            setStripeMsg(null);
            try {
              const r = await saveStripeKey({ key });
              const parts = [
                r.webhook === "created"
                  ? t("office.system.stripe.saved")
                  : t("office.system.stripe.webhookFailed", {
                      error: r.webhookError,
                      url: c.stripe.webhookUrl,
                    }),
                r.mobilePay === true
                  ? t("office.system.stripe.mobilePayOn")
                  : r.mobilePay === false
                    ? t("office.system.stripe.mobilePayOff")
                    : "",
              ];
              setWebhookHelp(r.webhook !== "created");
              setStripeMsg({
                ok: r.webhook === "created" && r.mobilePay !== false,
                text: parts.filter(Boolean).join(" "),
              });
            } catch (err) {
              setStripeMsg(
                identityError(err, t("office.system.stripe.invalid")),
              );
            }
          }}
        />
        <Message msg={stripeMsg} />
        {(webhookHelp || (c.stripe.source && !c.stripe.webhookSet)) && (
          <KeyForm
            id="stripe-webhook"
            label={t("office.system.stripe.webhookSecret")}
            button={t("office.system.stripe.webhookSave")}
            disabled={!unlocked}
            onSave={async (secret) => {
              try {
                await saveStripeWebhookSecret({ secret });
                setWebhookHelp(false);
                setStripeMsg({
                  ok: true,
                  text: t("office.system.resend.saved"),
                });
              } catch (err) {
                setStripeMsg(
                  identityError(err, t("office.system.stripe.invalid")),
                );
              }
            }}
          />
        )}
      </Section>

      <Section title={t("office.system.resend.title")}>
        <p className="text-lg">{t("office.system.resend.intro")}</p>
        <p
          className={
            c.resend.source
              ? "text-lg"
              : "text-destructive text-lg font-semibold"
          }
        >
          {c.resend.source
            ? t("office.system.resend.status", {
                last4: c.resend.last4,
                source: source(c.resend.source),
              })
            : t("office.system.notSet")}
        </p>
        <KeyForm
          id="resend-key"
          label={t("office.system.resend.newKey")}
          button={t("office.system.resend.save")}
          disabled={!unlocked}
          onSave={async (key) => {
            setResendMsg(null);
            try {
              const r = await saveResendKey({ key });
              setResendMsg({
                ok: true,
                text: [
                  t("office.system.resend.saved"),
                  r.fullAccess
                    ? t("office.system.resend.domains", {
                        list:
                          r.domains
                            .map((d) => `${d.name} ${d.verified ? "✓" : "✗"}`)
                            .join(", ") || "—",
                      })
                    : t("office.system.resend.sendOnly"),
                ].join(" "),
              });
            } catch (err) {
              setResendMsg(
                identityError(err, t("office.system.resend.invalid")),
              );
            }
          }}
        />
        <Message msg={resendMsg} />
      </Section>

      <Section title={t("office.system.sender.title")}>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setSenderMsg(null);
            try {
              const r = await saveSender(form);
              setSender(null);
              const domain = form.address.split("@")[1];
              setSenderMsg(
                r.domainVerified === false
                  ? {
                      ok: false,
                      text: t("office.system.sender.notVerified", { domain }),
                    }
                  : { ok: true, text: t("office.system.sender.saved") },
              );
            } catch (err) {
              setSenderMsg(identityError(err, t("common.somethingWentWrong")));
            }
          }}
        >
          <label htmlFor="sender-address" className="text-lg font-semibold">
            {t("office.system.sender.address")}
          </label>
          <input
            id="sender-address"
            type="email"
            className={bigInputClass + " max-w-xl"}
            value={form.address}
            disabled={!unlocked}
            onChange={(e) => setSender({ ...form, address: e.target.value })}
          />
          <label htmlFor="sender-name" className="text-lg font-semibold">
            {t("office.system.sender.name")}
          </label>
          <input
            id="sender-name"
            className={bigInputClass + " max-w-xl"}
            value={form.name}
            disabled={!unlocked}
            onChange={(e) => setSender({ ...form, name: e.target.value })}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              className="h-14 px-6 text-lg"
              disabled={!unlocked || !sender}
            >
              {t("office.system.sender.save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-14 px-6 text-lg"
              onClick={async () => {
                setTestMsg(null);
                try {
                  const r = await sendTestEmail();
                  setTestMsg({
                    ok: true,
                    text: t("office.system.sender.testSent", { to: r.to }),
                  });
                } catch (err) {
                  const detail =
                    (err as { data?: { detail?: string } })?.data?.detail ?? "";
                  setTestMsg({
                    ok: false,
                    text: t("office.system.sender.testFailed", {
                      error: detail,
                    }),
                  });
                }
              }}
            >
              {t("office.system.sender.test")}
            </Button>
          </div>
        </form>
        <Message msg={senderMsg} />
        <Message msg={testMsg} />
      </Section>
    </>
  );
}

/** "marina-2026-12-04-0330.dump" → which kind of backup it is. */
function kindOf(name: string) {
  if (/^marina-\d{4}-/.test(name)) return "nightly";
  const m = name.match(/^marina-([a-z-]+?)-\d{4}-/);
  return (
    (
      {
        manuel: "manual",
        "foer-gendan": "beforeRestore",
        "foer-opdatering": "beforeUpdate",
        opsaetning: "setup",
        uploadet: "uploaded",
      } as Record<string, string>
    )[m?.[1] ?? ""] ?? "other"
  );
}

const fmtWhen = (ms: number) =>
  new Date(ms).toLocaleString("da-DK", {
    timeZone: "Europe/Copenhagen",
    dateStyle: "medium",
    timeStyle: "short",
  });
const fmtSize = (b: number) =>
  b > 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} kB`;

function Backups() {
  const { t } = useTranslation();
  const { data, refetch } = useQuery(getBackups);
  const { unlocked } = useUnlocked();
  const identityError = useIdentityError();
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [done, setDone] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (!data) return null;

  const busyOr = (err: unknown, fallback: string): Msg =>
    errorCode(err) === "BACKUP_BUSY"
      ? { ok: false, text: t("office.system.backup.busy") }
      : identityError(err, fallback);

  if (!data.available)
    return (
      <Section title={t("office.system.backup.title")}>
        <p className="text-lg">{t("office.system.backup.unavailable")}</p>
      </Section>
    );

  if (done)
    return (
      <Section title={t("office.system.backup.title")}>
        <p
          role="status"
          className="rounded-md bg-green-50 p-4 text-lg font-medium text-green-900"
        >
          {t("office.system.backup.restored")}
        </p>
      </Section>
    );

  const offsiteFresh =
    data.offsiteOk && Date.now() - data.offsiteOk < 2 * 86_400_000;

  return (
    <Section title={t("office.system.backup.title")}>
      <p className="text-lg">
        {t("office.system.backup.intro", { days: data.keepDays })}
      </p>
      <p
        className={
          data.offsite && offsiteFresh
            ? "text-lg text-green-800"
            : "text-lg font-medium text-amber-800"
        }
      >
        {!data.offsite
          ? t("office.system.backup.noOffsite")
          : offsiteFresh
            ? t("office.system.backup.offsiteOk", {
                when: fmtWhen(data.offsiteOk!),
              })
            : t("office.system.backup.offsiteOld")}
      </p>
      <div>
        <Button
          className="h-14 px-6 text-lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const r = await makeBackup();
              setMsg({
                ok: true,
                text: t("office.system.backup.made", { name: r.name }),
              });
              await refetch();
            } catch (err) {
              setMsg(busyOr(err, t("office.system.backup.failed")));
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("office.system.backup.makeNow")}
        </Button>
      </div>
      <Message msg={msg} />

      <h3 className="mt-2 text-xl font-semibold">
        {t("office.system.backup.list")}
      </h3>
      {data.backups.length === 0 ? (
        <p className="text-lg">{t("office.system.backup.none")}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {data.backups.map((b) => (
            <li key={b.name} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold">{fmtWhen(b.time)}</div>
                  <div className="text-muted-foreground text-base">
                    {t(`office.system.backup.kinds.${kindOf(b.name)}`)} ·{" "}
                    {fmtSize(b.size)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="h-12 text-base"
                    disabled={!unlocked}
                    title={unlocked ? undefined : t("office.identity.required")}
                    onClick={async () => {
                      setMsg(null);
                      try {
                        const r = await api.get("/system/backups/download", {
                          searchParams: { name: b.name },
                        });
                        const url = URL.createObjectURL(await r.blob());
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = b.name;
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 10_000);
                      } catch {
                        setMsg({
                          ok: false,
                          text: t("office.identity.required"),
                        });
                      }
                    }}
                  >
                    <Lock className="size-4" aria-hidden />{" "}
                    {t("office.system.backup.download")}
                  </Button>
                  <Button
                    variant="outline"
                    className="border-destructive text-destructive h-12 border-2 text-base"
                    disabled={!unlocked}
                    onClick={() => {
                      setRestoring(b.name);
                      setTyped("");
                      setMsg(null);
                    }}
                  >
                    <Lock className="size-4" aria-hidden />{" "}
                    {t("office.system.backup.restore")}
                  </Button>
                </div>
              </div>
              {restoring === b.name && (
                <div className="border-destructive flex flex-col gap-3 rounded-md border-2 p-4">
                  <h4 className="text-xl font-semibold">
                    {t("office.system.backup.restoreTitle", {
                      when: fmtWhen(b.time),
                    })}
                  </h4>
                  <p className="text-lg">
                    {t("office.system.backup.restoreWarning")}
                  </p>
                  <label
                    htmlFor="restore-type"
                    className="text-lg font-semibold"
                  >
                    {t("office.system.backup.restoreType")}
                  </label>
                  <input
                    id="restore-type"
                    autoComplete="off"
                    className={bigInputClass + " max-w-xs"}
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                  />
                  {busy && (
                    <p className="text-lg font-medium">
                      {t("office.system.backup.restoring")}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant="destructive"
                      className="h-14 px-6 text-lg"
                      disabled={busy || typed.trim() !== "GENDAN"}
                      onClick={async () => {
                        setBusy(true);
                        setMsg(null);
                        try {
                          await restoreBackup({
                            name: b.name,
                            confirm: "GENDAN",
                          });
                          setDone(true);
                          setTimeout(() => window.location.reload(), 20_000);
                        } catch (err) {
                          const code = errorCode(err);
                          setMsg(
                            code === "BACKUP_NEWER"
                              ? {
                                  ok: false,
                                  text: t("office.system.backup.newer"),
                                }
                              : busyOr(
                                  err,
                                  t("office.system.backup.restoreFailed"),
                                ),
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("office.system.backup.restoreConfirm")}
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-14 text-lg"
                      disabled={busy}
                      onClick={() => setRestoring(null)}
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="backup-upload" className="text-lg font-semibold">
          <Lock className="mr-1 inline size-4" aria-hidden />{" "}
          {t("office.system.backup.upload")}
        </label>
        <p className="text-muted-foreground text-base">
          {t("office.system.backup.uploadHint")}
        </p>
        <input
          id="backup-upload"
          ref={file}
          type="file"
          accept=".dump"
          disabled={!unlocked || busy}
          className="text-lg"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            setMsg({ ok: true, text: t("office.system.backup.uploading") });
            try {
              const r = await api.post("/system/backups/upload", {
                body: f,
                headers: { "Content-Type": "application/octet-stream" },
                timeout: false,
              });
              const { name } = await r.json<{ name: string }>();
              setMsg({
                ok: true,
                text: t("office.system.backup.uploaded", { name }),
              });
              await refetch();
            } catch (err) {
              // ky v2 reads the error body into err.data.
              const code = (err as { data?: { code?: string } }).data?.code;
              setMsg(
                code === "NOT_A_BACKUP"
                  ? { ok: false, text: t("office.system.backup.notABackup") }
                  : code === "BACKUP_BUSY"
                    ? { ok: false, text: t("office.system.backup.busy") }
                    : code === "IDENTITY_REQUIRED" || code === "APP_REQUIRED"
                      ? { ok: false, text: t("office.identity.required") }
                      : { ok: false, text: t("office.system.backup.failed") },
              );
            } finally {
              setBusy(false);
              if (file.current) file.current.value = "";
            }
          }}
        />
      </div>
    </Section>
  );
}
