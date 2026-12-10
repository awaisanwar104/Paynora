import { cookies } from "next/headers";
import QRCode from "qrcode";
import { requireCompany } from "@/lib/auth";
import { db } from "@/lib/db";
import { openSecret, otpauthUrl } from "@/lib/two-factor";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { TwoFactorPanel } from "../books-forms";

export const metadata = { title: "Sign-in security" };

export default async function SecurityPage() {
  const ctx = await requireCompany();
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { totpEnabledAt: true, _count: { select: { recoveryCodes: { where: { usedAt: null } } } } } });
  let qr: string | null = null, secret: string | null = null;
  if (!user.totpEnabledAt) {
    const sealed = (await cookies()).get("pn_2fa_setup")?.value;
    if (sealed) {
      try {
        secret = openSecret(sealed);
        qr = await QRCode.toDataURL(otpauthUrl(secret, ctx.user.email), { margin: 1, width: 200 });
      } catch { secret = null; }
    }
  }
  return (
    <>
      <PageHeader title="Sign-in security" description="Two-step login asks for a code from your phone after your password, so a stolen password alone can't open your books." />
      <section className="pn-card max-w-[760px] p-6">
        <h2 className="mb-2 text-[20px] leading-[30px]">Two-step login</h2>
        <TwoFactorPanel enabled={!!user.totpEnabledAt} qr={qr} secret={secret}
          status={user.totpEnabledAt && <><span className="text-success">On</span> since {formatDate(user.totpEnabledAt)}. You have {user._count.recoveryCodes} unused recovery code{user._count.recoveryCodes === 1 ? "" : "s"}.</>} />
      </section>
    </>
  );
}
