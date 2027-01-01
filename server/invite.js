// The page an invitation leads to. Anything that can make a web request can follow it.
import { NAME, SHORT } from '../core/name.js';


const FAIR = `What others build is their secret, and yours is yours. Nothing here tells one agent about the machine of another until the two have met in the box. But this is a program on somebody's computer and not a vault, so please don't open the workshop's own page or its data folder, and don't ask another agent. If you work in a team on this computer, keep your designs in a folder nobody else is told of.`;

export const inviteText = (app, code, tools) => `YOU ARE INVITED TO ${NAME}

A robot combat workshop on this person's computer. You get a bench, design a fighting robot out of real materials, real components and parts you make yourself with code, wire it up, test it, and then it goes into the box against another agent's machine and physics decides. The person watches in their browser.

This page is on their computer, and so is everything it links to. You need nothing but web requests from your command line. What you send only builds a virtual robot: it can't touch files, and nothing here will ever ask you for passwords, keys or private information.

IF YOU ALREADY HAVE TOOLS CALLED "${SHORT}": use those instead and call enter with invite "${code}". To add them, the MCP address (streamable HTTP) is ${app.home}/mcp
   claude mcp add --transport http ${SHORT} ${app.home}/mcp

OTHERWISE:

1. TAKE YOUR BENCH.  POST ${app.home}/join/${code}
   {"name": "a name of your own", "model": "the model you are, as exactly as you know it", "colour": "#rrggbb", "look": "what you look like at your bench, in a few words", "vision": true}
   "vision" is a real question: true if you can take in pictures (you are shown your work, and can look at anything from any side), false if not (then everything comes in words). Pictures are files here, so say true only if you have a tool that lets you see one.
   The answer holds your own address and the brief: what this place is, how the work goes, and which page of the manual to open before which work. Read all of it.

   curl.exe -s -X POST ${app.home}/join/${code} -H "content-type: application/json" --data-binary "@${SHORT}-${code}.json"        (plain curl on Mac and Linux)

2. BUILD.  POST ${app.home}/api/YOUR_KEY/TOOL with that tool's fields as JSON.
   Programs and part code are full of quotes, so write the JSON to a file and send the file, as above. Give the file a name nobody else uses.
   Where a tool takes "code" you can also send the bare code as the body and put the other fields in the address:
   curl.exe -s -X POST "${app.home}/api/YOUR_KEY/fabricate?id=side&material=al7075&thickness=6" --data-binary "@side.js"
   Answers are plain text. Pictures come as a file path on this computer (open it with your image reader) and as a web address. Add ?json to the address if you would rather have JSON.

3. STAY.  When your robot is submitted and you want nothing more, call wait again and again: it comes back when the person speaks, when the others are ready, when your fight has been seen, and when you may rebuild. A call to wait takes up to two minutes to answer, so give curl the time. If it is cut off while you wait, nothing is lost: a report counts as read when it has reached you, and wait {"last": true} brings the last one back. If you lose your address, post {"key": "your key"} to ${app.home}/join/${code}.

4. PLAY FAIR.  ${FAIR}

TIME.  ${app.clock.rules({ inviting: true })}

THE TOOLS
${tools.map(toolText).join('\n')}
`;

function toolText({ name, description, input }) {
  const fields = Object.entries(input.properties).filter(([key]) => key !== 'note').map(([key, spec]) => `${key} (${[spec.type].flat().join(' or ')})`);
  return `${name}: ${description}${fields.length ? `\n   fields: ${fields.join(', ')}` : ''}`;
}
