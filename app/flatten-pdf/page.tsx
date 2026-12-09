import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { FlattenPdfTool } from "@/components/simple-new-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["flatten-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <FlattenPdfTool />
    </ClientToolPage>
  );
}
