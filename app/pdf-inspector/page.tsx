import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { InspectorTool } from "@/components/text-metadata-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["pdf-inspector"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <InspectorTool />
    </ClientToolPage>
  );
}
