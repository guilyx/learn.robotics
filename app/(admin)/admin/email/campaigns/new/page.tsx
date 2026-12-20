import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { emailOrigin } from "@/lib/email/origin";
import { Accent, PageHeader } from "@/components/admin/ui";
import { CampaignComposer } from "@/components/admin/CampaignComposer";

export const metadata = { title: "New campaign" };

export default async function NewCampaignPage() {
  const { user } = await requireAdminPage();
  const origin = await emailOrigin();
  return (
    <>
      <Link href="/admin/email/campaigns" className="text-sm text-ink-3 transition hover:text-ink">
        ← Campaigns
      </Link>
      <div className="mt-3">
        <PageHeader
          eyebrow="Email · New campaign"
          title={
            <>
              Say one <Accent>thing</Accent> well.
            </>
          }
        >
          Nothing goes out until you send or schedule it. The preview and the recipient count update as you type.
        </PageHeader>
      </div>
      <CampaignComposer
        adminEmail={user.email}
        initial={{
          id: null,
          name: "",
          subject: "",
          preheader: "",
          body: `Hi {{first_name}},\n\nOne short idea, in a sentence or two.\n\n[[Open learn.robotics|${origin}/learn]]\n\nSee you there,\nlearn.robotics`,
          category: "news",
          channels: ["email", "app"],
          audience: {},
          status: "draft",
          scheduledAt: null,
          updatedAt: null,
        }}
      />
    </>
  );
}
