import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { PageSizeTool } from "@/components/simple-new-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["page-size"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <PageSizeTool />
    </ClientToolPage>
  );
}
