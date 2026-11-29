import { Release } from "./download";

/**
 * What an invitation looks like after the # of its link: a ward's document id of 22 characters,
 * a dot and the invite's seed of 43, all base64url. The app writes it (InvitationLink::code) and
 * the installer finds it in its own file name (packaging/windows/invitation.iss).
 */
export const InvitationPattern = "^[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}$";

/**
 * What a link carries after its #: the invitation, then a dot and the ward's name,
 * percent-encoded, which is there for the person to read and decides nothing. Null when the
 * invitation does not read. The join page runs this in the browser, from this function's own
 * text, so it uses nothing outside itself.
 */
export function readLink(hash: string, pattern: string): { invitation: string; ward: string } | null
{
    const invitation = hash.slice(0, 66);
    if (!new RegExp(pattern).test(invitation) || (hash.length > 66 && hash[66] !== "."))
    {
        return null;
    }
    let ward = "";
    try
    {
        ward = decodeURIComponent(hash.slice(67));
    }
    catch
    {
        ward = "";
    }
    return { invitation, ward };
}

/**
 * The name the installer is downloaded under: WardPlanning, the ward's name without a closing
 * "Ward", and the invitation, as WardPlanning-Tanglewood-<invitation>.exe. Of the ward's name
 * only letters and digits are kept, so the one dot before .exe is the invitation's own, which is
 * how the installer finds the invitation. The join page runs this in the browser, as readLink.
 */
export function downloadName(invitation: string, ward: string): string
{
    const label = ward.replace(/\s+ward\s*$/i, "").replace(/[^A-Za-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");
    return "WardPlanning-" + (label === "" ? "Setup" : label) + "-" + invitation + ".exe";
}

/**
 * Whose steps the page shows: "edge", "chrome" or "firefox" for a browser that says it is that
 * one, and "other" for the rest. brands are the names navigator.userAgentData lists, which Edge
 * and Chrome have and Firefox lacks; a browser built on Chrome's engine lists its own name
 * there, not Chrome's. The join page runs this in the browser, as readLink.
 */
export function browserOf(userAgent: string, brands: string[]): string
{
    if (brands.includes("Microsoft Edge"))
    {
        return "edge";
    }
    if (brands.includes("Google Chrome"))
    {
        return "chrome";
    }
    if (brands.length === 0 && userAgent.includes("Firefox/"))
    {
        return "firefox";
    }
    return "other";
}

/** What Windows shows for an installer it does not know, and the two clicks past it. */
const WindowsBox = `"Windows protected your PC", click <b>More info</b>, then <b>Run anyway</b>`;

/**
 * The steps from the download's start to the app starting, for each browser browserOf names:
 * what that browser and Windows say about an installer they do not know, in the words to look
 * for, and what to click. Each is what the browser showed for this installer when it was tried.
 * The page adds a last step, the same for all.
 */
export const Steps: Record<string, string[]> = {
    edge: [
        `Edge says the file <b>"isn't commonly downloaded"</b>. Click the three dots (<b>...</b>) beside that message, then <b>Keep</b>.`,
        "In the box that opens, click the small arrow on the <b>Delete</b> button, then <b>Keep anyway</b>.",
        "Click <b>Open file</b>.",
    ],
    chrome: [
        `Chrome says <b>"Suspicious download blocked"</b>. Click that message.`,
        "Click <b>Download suspicious file</b>.",
        `Open the file. Windows says ${WindowsBox}.`,
    ],
    firefox: [
        "Open the file from Firefox's list of downloads.",
        `Windows says ${WindowsBox}.`,
    ],
    other: [
        "Open the file once it has downloaded. If your browser warns about the download, choose to keep it.",
        `If Windows says ${WindowsBox}.`,
    ],
};

/** The steps of one browser as a list, shown from the start only for "other", which the script changes. */
function stepsList(browser: string): string
{
    const items = Steps[browser].map((step) => `<li>${step}</li>`).join("\n");
    return `<ol class="steps" data-browser="${browser}"${browser === "other" ? "" : " hidden"}>
${items}
<li class="last">Ward Planning installs and opens.</li>
</ol>`;
}

/**
 * The page an invitation link opens. The invitation is the part of the link after the #, which
 * a browser keeps to itself, so this page is the same for every invitation and the server never
 * sees one. Its script reads the invitation in the browser and names the installer's download
 * after it, and the installer hands the invitation on to the app from its own file name. A link
 * whose invitation does not read, as one cut short in an email, is told so in place of a
 * download that would join nothing.
 *
 * People click the download and read nothing else first, so the steps past the warnings come
 * after the click: until then the page shows the download and, large, that the page will say
 * what to do next; the click starts the download and turns the page over to the steps of the
 * browser it is open in. Where no script runs, the steps show from the start.
 */
export function joinPage(releases: Record<string, Release>): Response
{
    const offer = releases.windows === undefined
        ? "<p>No installer is available yet.</p>"
        : `<p>Ward Planning runs on Windows. Open this link on your Windows computer.</p>
<div id="start">
<p><a id="download" class="button" href="/installer/windows" download="WardPlanning-Setup.exe">Download Ward Planning for Windows</a></p>
<p id="notice" hidden>After you click, this page shows what to do next.</p>
</div>
<div id="next">
<h2 id="heading">After the download:</h2>
<p>Your browser or Windows will warn you about this download, because Ward Planning is new to them. Here is what you will see and what to click:</p>
${Object.keys(Steps).map(stepsList).join("\n")}
<p id="again" hidden><a id="repeat" href="/installer/windows" download="WardPlanning-Setup.exe">Download again</a></p>
</div>`;
    const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>A ward shared with you in Ward Planning</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 34em; margin: 2em auto; padding: 0 1em; line-height: 1.5; }
#invited { font-size: 1.2em; font-weight: bold; }
.button { display: inline-block; padding: 0.7em 1.4em; border-radius: 0.4em; background: #1f5fa8; color: #ffffff;
    font-weight: bold; text-decoration: none; }
#notice { font-size: 1.5em; font-weight: bold; padding: 0.6em 0.8em; border: 3px solid #d98e00; border-radius: 0.4em;
    background: #fff1c2; color: #3a2a00; }
#next { padding: 0.2em 1em 0.6em; border: 3px solid #1f5fa8; border-radius: 0.4em; background: #e8f1fb; }
#next h2 { font-size: 1.6em; margin-bottom: 0.2em; }
.steps { font-size: 1.25em; }
li { margin-bottom: 0.6em; }
</style>
</head>
<body>
<h1>Ward Planning</h1>
<p id="invited" hidden>A ward has been shared with you in Ward Planning.</p>
<p id="incomplete" hidden>This invitation link is not complete. Ask the sender to send it again.</p>
<div id="offer">
${offer}
</div>
<script>
const readLink = (${readLink.toString()});
const downloadName = (${downloadName.toString()});
const browserOf = (${browserOf.toString()});
const brands = navigator.userAgentData ? navigator.userAgentData.brands.map((each) => each.brand) : [];
const browser = browserOf(navigator.userAgent, brands);
const browserNames = { edge: "Edge", chrome: "Chrome", firefox: "Firefox" };
for (const steps of document.querySelectorAll(".steps"))
{
    steps.hidden = steps.dataset.browser !== browser;
}
const hash = location.hash.slice(1);
const link = readLink(hash, ${JSON.stringify(InvitationPattern)});
const download = document.getElementById("download");
function showNext()
{
    document.getElementById("start").hidden = true;
    document.getElementById("again").hidden = false;
    const next = document.getElementById("next");
    next.hidden = false;
    next.scrollIntoView();
}
if (download !== null)
{
    // The steps wait for the click, which is when they are wanted.
    document.getElementById("heading").textContent =
        browserNames[browser] === undefined ? "Next:" : "Next, in " + browserNames[browser] + ":";
    document.getElementById("next").hidden = true;
    document.getElementById("notice").hidden = false;
    download.addEventListener("click", showNext);
}
if (link !== null)
{
    const invited = document.getElementById("invited");
    if (link.ward !== "")
    {
        invited.textContent = link.ward + " has been shared with you in Ward Planning.";
    }
    invited.hidden = false;
    if (download !== null)
    {
        download.download = downloadName(link.invitation, link.ward);
        document.getElementById("repeat").download = download.download;
        for (const last of document.querySelectorAll(".last"))
        {
            last.textContent =
                "Ward Planning installs and opens. It asks for a name for this computer, your name and your email, "
                + "then asks whether to open "
                + (link.ward !== "" ? link.ward : "the ward") + ".";
        }
    }
}
else if (hash !== "")
{
    document.getElementById("incomplete").hidden = false;
    document.getElementById("offer").hidden = true;
}
</script>
</body>
</html>
`;
    return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/**
 * The installer of a platform's current release, passed through from where the release keeps
 * it, so a page of this server can name the download. It sends no file name of its own, which
 * would take the place of the one the page gives. 502 when the release's file cannot be had.
 */
export async function installer(release: Release): Promise<Response>
{
    let upstream: Response;
    try
    {
        upstream = await fetch(release.url);
    }
    catch
    {
        return new Response(null, { status: 502 });
    }
    if (!upstream.ok)
    {
        return new Response(null, { status: 502 });
    }
    const headers = new Headers({ "Content-Type": "application/octet-stream" });
    const length = upstream.headers.get("Content-Length");
    if (length !== null)
    {
        headers.set("Content-Length", length);
    }
    return new Response(upstream.body, { headers });
}
