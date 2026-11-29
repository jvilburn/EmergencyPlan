# The Shared Ward

A ward is an encrypted document that carries its own access list. The users holding one
open see each other, and see each other's work as it happens.

This is the whole design: what the file is, who can read it, how it is shared, and what
the server does.

**This is a design document, not an implementation plan.** It says what the system does and
why. Which code changes, where, and what the code does today belong to the implementation
plan, and a review of this document judges the design: it reports what would change the
design or mislead whoever implements it, and treats the *Settled* list as decided.

## Purpose

Ward leaders need custom views of member data that the official church tools do not
provide, and bishoprics commonly build those views in shared Google Sheets. Church
policy asks that member data live in official systems. Ward Planning resolves that
tension by keeping the data in a document only the people its leaders add can read.

**Sharing has to be something a busy, non-technical counselor can set up in a couple of
minutes.** That is the primary goal, and it decides the shape of everything below.

The obvious approach, an encrypted file in a folder that Google Drive or OneDrive already
synchronises, fails that test on one specific point: it creates **two access lists that
have to be kept in agreement.** Adding a counselor means sharing the folder in the
provider's own interface *and* granting access in the app; removing means both, and
forgetting the folder step leaves that person with write access and version history. Each
is a step a casual user performs wrong. Before any of it, every member needs an account
with the same provider, the sync client installed, and the ability to find the
synchronised folder on disk.

**So the app talks to a Ward Planning server directly, and the ward itself is the access
list.** Sharing is: send someone an invitation, they install and open it. No provider account,
no sync client, no folder path, and no second list anywhere.

**Every member still keeps a complete local file.** It opens, edits and saves with no
network at all, which is what makes the application dependable during an emergency, the
moment it exists for. The server holds the authoritative copy, in the same encrypted
bytes the local file holds, and can read none of them.

Every document is a ward on the server from its first save that reaches the network,
starting as a ward of one. Sharing it is inviting someone, with no step before it.

## Scope

This covers the encrypted document, who has access to it, concurrent use, and the
contract between the app and the server. The server's own implementation and operation
are a companion piece of work; what follows fixes the interface that work has to present,
and *Hosting notes* says where it runs.

Two related ideas surfaced during design and are deferred to their own work:

- **Spreadsheet sync**: column-mapped add and remove against an external `.csv` or `.xlsx`
- **Native talks tracker**: speaking history held in the document itself

## Decisions

| Question | Decision |
|---|---|
| Primary goal | Sharing that a non-technical user completes in a couple of minutes |
| Where the authoritative copy lives | A Ward Planning server, reached by the app directly |
| Server address | Built into the app, with an advanced override; documents carry only their id |
| Where the server runs | Cloudflare Workers, one SQLite-backed Durable Object per ward; its code in `server/` in this repository |
| Local copy | Complete, always present, fully editable offline |
| Running instances | One per user (see *Receiving an invitation*) |
| Where the local file lives | Local application data (`QStandardPaths::AppLocalDataLocation`), keyed by document id; the user never chooses a path |
| Third-party sync folders | Not built. |
| Update files | A version on disk, sent by email or message and opened like a fetch, so wards keep sharing once the server is gone. Sent only with the server turned off; taken with it on or off (see *Update files*) |
| Using the server | *Use the Ward Planning server*, a switch in *Settings*, on by default and app-wide. It is turned off only once the server has shut down, and then every ward shares by update files (see *If the server goes away*) |
| Which version wins | Each version's header carries its number and its writer; the higher number wins, then the higher writer fingerprint. Every transport follows this one rule. |
| The split of responsibility | **The ward says who may read it; the server stores versions and relays changes.** Besides keeping only a higher-numbered version, the server checks only that a write's header is well formed and names its document, and that its signer is the header's writer and is named by the current header, or for a new document by its own. |
| Who has access | The access list inside the encrypted payload: users, their devices, and open invites |
| Key model | Envelope encryption, one data key per document, sealed to each device |
| Key generation | Silent, only when no key file exists. No user-visible key material. |
| Server authentication | None. Each write and each channel carries an Ed25519 signature the current header admits, or for a new document its own header. |
| Joining | A one-time invitation, opened in the app: a link with the server on, a file with it off |
| Roles | Admin or member, held in the access list, a convention among honest clients |
| Who may add | An admin adds a user; anyone adds their own devices |
| Who may remove | An admin removes a user; anyone removes their own devices, or leaves |
| Removal | One push without their devices, which rotates the data key |
| Concurrent use | Presence while connected, every edit a version, and offline commands replayed onto the current version. Content and access changes take the same path. |
| A replay that changes nothing | Runs to completion and pushes, though the pushed version matches the server's content. It is rare, so it follows the ordinary path. |
| Private key storage | A file in local app data, readable only by its user, holding the secret halves, as SSH keys are kept. Local app data does not roam. |
| Crypto library | libsodium 1.0.22 or later from vcpkg, to be pinned in the manifest |
| Document storage | One encrypted payload. Replay happens on the model, so storage stays simple. |
| Encryption coverage | Every document; a past emergency is kept as its summary report |
| File extension | `.wardplanning`, for each ward's file in app data; `.wardupdate`, for an update file |

### Settled, and not for review to reopen

Each of these was weighed and decided. A review that finds one should treat it as the
design's answer, not a gap:

- **Code sites and what the code does today are not in this document**; they belong to the
  implementation plan.
- **Replay, never reconciliation** of two finished versions.
- **One emergency at a time**; two offline starts become one emergency.
- **A family with no address cannot be placed on the map**: coordinates belong to addresses
  (see *Saving*), so the coordinate fields are disabled for it.
- **Ending an emergency saves its report and removes the response.** A change replayed onto
  a response that has ended conflicts, which abandons that responder's journal to a
  to-redo file. It takes a responder whose work in that response has not landed when the
  end does; one working only in a response they started offline is unaffected.
- **No base copy, no save counter, no debounce.**
- **No exported copies.** A copy would be sealed to the ward's devices, each of which already
  holds the ward; *Show in folder* opens the `wards` folder with the ward's own file
  selected. Update files and invitations carry a version to another device and are not
  copies kept for their own sake; the developer-only export under *Debugging*, off by
  default, is the one other file holding the ward.
- **Installing an older Ward Planning over a newer one is not supported.**
- **1.0 `.emergencyplan` files are not migrated**, and their teams, tags, assets, special
  needs and notes are not carried over.
- **An unreadable head stalls sharing** until the operator repairs it (see *Threat
  model*). A head that ranks below this device's copy is pushed over (see *Every edit is a
  version*). A ward this device has already had
  from or given to the server, which the server now answers `404` for - deleted and since
  pruned, pruned while in use, or lost - is a removal (see *Everything else, from the
  document*). A ward not yet on the server makes its first push as usual.
- **Notes group people and families**: each person and each family holds a free-text note,
  which the text search matches.
- **No bandwidth estimate**; whole-blob-per-edit holds during an emergency too.
- **No guards against a future developer's mistake**, such as a command type left out of
  the registry.
- **Items under *Open points* are known.**
- **The defences are proportionate to a ward directory**: names, addresses, phone numbers
  and birth dates, not money or credentials. A review should weigh a threat by what this
  data is worth to an attacker, as *Threat model* sets out, and not propose defences sized
  for a bank.
- **Unknown outcomes settle at the next look.** A lost reply, an unreachable server or an
  app closed too soon leaves an operation unknown until the device next looks. An operation
  that saved nothing before pushing - a join, a Leave, a delete - is looked at again only
  when the user repeats it. The gaps this leaves are accepted.
- **Restoring app data from a backup is not supported.** A device gets its wards back from
  the server, except one it created and has not yet sent, which lives only in its own file
  until its first push.
- **Changing the server override starts afresh**: every ward from the old server is treated
  as removed. The override is for testers and self-hosters.
- **A lapsed domain, and whoever might register it, is not a threat this design weighs.**
- **A misbehaving server, or whoever holds the domain, may disrupt in any way that leaks
  nothing**: stall sharing, lose versions, or make devices treat a ward as removed. The
  design defends against the server learning anything, not against it getting in the way.
- **Server error recovery is out of scope**: repairing a bad version, restoring from backup,
  and what an export must carry for a successor belong to the server's own design.
- **How the imports match families and members, and which family fields a ministering
  import fills, are settled during implementation**, against real PDFs (see *Imports*).
- **A directory's date is its PDF file's modification time**, the only date a directory
  PDF carries.
- **Two directory imports can add one new family or member twice** when both list it and
  neither has landed when the other is built. An import gives each family and member it
  cannot match a fresh id, so the one that lands second finds none of its additions already
  there and adds them. The duplicate stays until a user removes it, or until the next
  directory import that is the newer source: that import matches one copy and removes the
  other, with anything attached only to it.

### Words the user sees

The app is for casual users, so what it shows is plain words, never the design's own terms.
This document uses its terms for precision; the interface uses these:

| In this design | In the app |
|---|---|
| document | ward |
| access list | *Who has access* |
| user | user, or the user's name |
| this device's user's name and email | *Your name* and *Your email*, in *Settings* |
| device | device |
| invite (user / device) | *Add a user* / *Add a device*, and the invitation and its message |
| remove a user | *Remove* |
| remove a device | *Remove device*; *Remove this device* for your own |
| leave | *Leave* |
| withdraw an invite | *Withdraw invite* |
| role | *admin* / *member*; *Make admin* / *Make member* |
| conflict, abandoned replay | *Your changes could not be applied, because the ward changed first* |
| to-redo file | *To redo*, in the file's name; *These need doing again*, inside it |
| journal, unpushed changes | *Your changes are saved here and will go up when the connection returns* |
| entries no version this device holds carries, with the server off | *You have changes to share*; *Send Update* |
| update file | *update*; *Send Update* |
| every email the update's dialog lists, copied | *Copy Emails* |
| the server switch | *Use the Ward Planning server*, in *Settings* |
| no longer this device's | *This ward is no longer shared with this device* |

Terms with no place in the interface at all: push, fetch, replay, version (of a ward; the
app's own version is an everyday word), head, base,
journal, landed mark, key, data key, rotation, seal, fingerprint, header, payload, document
id, link (as a verb), unlink. New interface text follows the same rule: a word a casual
user would use, or none.

## Threat model

Naming this explicitly, because several design choices only make sense against it.

**What is being protected, and how much.** The document holds a ward's member directory:
names, addresses, phone numbers, birth dates, family relationships, and the ward's own
planning notes. That deserves real protection, and should not sit readable on a server or
in a stray file, but it is not money, credentials, or secrets anyone would mount an
elaborate attack for. Easier routes to the same data already exist: a focused phishing
attack on a ward leader's church website login yields the whole directory with far less
effort than anything this design could be attacked with.

So the defences are proportionate. The design protects against the realistic failures (a
server operator who can read what it stores, a lost or stolen device, a mistaken share, a
file that leaks) and keeps each defence cheap in code and invisible in use. **Attacks
that need collusion, or a chain of unlikely steps, are accepted rather than defended**,
and are listed below in a line each. Where a defence would cost usability or much code,
the simpler design wins.

**The server is trusted to store and to serve, and with nothing else.** It is not trusted
with the content, and it is not trusted with who has access either: both live in the
encrypted payload, and a client seals the data key only to a device it approved itself or
that an earlier version already held. A client takes a new version only when it descends
from one it already holds, sharing a key with it (see *Former keys*),
so once a device holds a version, the server cannot hand it a ward of the server's own
making; its first download is the accepted exception below.

**Defended against.** The server operator reading member data; the operator is the
application's author, and the design keeps that from being a matter of trust. Anyone who
obtains a file without ever having held a key. A removed user writing anything, which
the server refuses because the current header no longer names them, and which every device
that has taken the removal refuses in an update file. A user removed by
an admin reading a later version obtained some other way, which is under a key they never
held. Silent corruption or truncation.

**A misbehaving server can disrupt, and cannot read.** The design defends against the
server learning anything, not against a buggy or hostile server getting in the way, which
it could do anyway by refusing to serve. A head that leaves this device out is taken as a
removal: the device drops its unsent changes and its copy turns read-only, offered for
deletion (see *Everything else, from the document*), whether the removal was real or the
server's mistake. Deleting the copy is the user's action rather than the server's; files
copied out of app data, and devices that never reconnect, keep what they had either way.

**Detected, not prevented.** Tampering with a local file's header, including its document
id: the header is bound as associated data, so a modified local file fails to decrypt
rather than quietly attaching itself to a different document. **A rolled-back head** from a
server fault: a head that ranks below the version this device holds is not taken, and the
device pushes its copy over it (see *Every edit is a version*). A version's number and
writer are in its header, which the payload binds, so no server can relabel an old version
as a newer one; serving an old version is the accepted stale-version case below.

**Inside the trust boundary.** Every key holder can read everything and write whatever
they like into the document. Admins also decide who has access. A ward's admins are its
bishopric and clerks, the people who would hold that authority anyway, and the design
trusts them with it.

**Accepted: roles are a convention.** The server cannot read the access list, so it cannot
tell an admin from a member. A member with a modified client could add a user, but that
member already holds the key and could hand the data over directly. The role exists to
keep well-meaning users from over-sharing, and the design and the user guide never call
it a security measure.

**Accepted: one compromised admin device can remove everyone.** An admin device in
hostile hands could remove every other user from the ward's future. This was weighed
against requiring a second admin's approval and judged the better trade: the realistic
threat is a lost device, not a hostile one, and what a lost device needs is someone able
to remove it quickly and alone. A removal made offline replays with the rest of its
journal, so an unrelated conflict hands it back as well, and the message says that user
still has access until it is redone. A hostile use is visible at once, because every access
change is announced, and everyone keeps the copy they hold. **Recovery is a new ward:**
someone creates a fresh document, imports the ward directory and ministering PDFs again,
and invites users again; the old ward is abandoned to whoever took it. Content vandalism,
already possible for any key holder, is recovered the same way.

**Accepted: a device's own copy is as safe as the device.** Its key file sits beside its
ward files, so the copy is protected by the device's login and disk encryption; removing a
lost device protects what is written after.

**Accepted: a stolen, unlocked device acts as its owner.** It can read everything, write
content, remove its owner's other devices, add devices of the thief's own, including through an invite it left open, and on an
admin's device anything an admin can do. Its owner removes it from another device, or any
admin removes the owner, who is then invited again. Planted devices are shown for what
they are: each appears under its owner's name, and the owner removes any they do not
recognise.

**Accepted: an intercepted invitation gets in.** Whoever opens the invitation first gets in,
under the name they give. Interception of a device invite puts the interceptor in as one of
the inviter's devices, so the inviter sees a device they did not add and removes it, which
rotates the key. Interception of a user invite shows up in the access list as a user the
inviter did not expect, or under the expected name if the interceptor guessed it; either
way the real recipient finds their invitation already used and says so. In both cases the entry
is visible and removable, which is the accepted answer at this threat level.

**Accepted: a new member's first install trusts the server's download page**, as their
first download trusts the server. An update is the same trust again: the app runs the
installer the server lists.

**Accepted: an invitation link trusts the server's join page.** The link's seed is read by
the join page's script, and its installer is served by the server, on every click; a hostile
operator could change either.

**Accepted: a device's first download is taken as it stands.** A device holding no
readable version of a ward - newly joined, after its app data was cleared, or with a local
file it cannot read - has nothing for the first version to descend from, so a hostile operator could hand it a ward of its own
making at that moment. What the device then writes into it would be readable by the
operator. Every later version must descend from the one it took. A device with an
unreadable file downloads rather than waiting to be invited again, so a corrupted file
does not lock its user out of their own ward.

**Accepted: a departing device knows the next key.** Leave and *Remove this device* are
the departing device's own push, and that push rotates, so that device generates the new
key; a modified client could keep it and read later versions. Both are voluntary, the
device already held everything, and the next removal rotates again.

**Accepted: a channel-open signature replays.** It covers the call and the document id,
so a captured one could make a third party appear present. The gain to an attacker is a
lie about who is here, and nothing is exposed, so a challenge is not worth its machinery.

**Accepted: a hostile operator can split members onto separate copies, or serve a stale
version.** Members would see different or stale work while believing they were current.
Nothing is exposed and every member keeps their own edits; the gain to an attacker is
disruption only.

**Accepted: an unreadable head stalls sharing.** A head that ranks at or above this
device's copy and that every client refuses - written by a client bug, or corrupted in
storage - stops the devices that see it from pushing. Repairing the server is the server's
own design, outside this one. A server restored to versions older than members hold is
pushed over by the first member it names to look (see *Every edit is a version*).

**Cleaned up when the user asks.** A removed member's local copy: their app offers to
delete it once it learns the ward is no longer theirs.

**Outside the app's reach.** Summary reports, which remain
plaintext PDFs, and to-redo files, which are plain text.

**Known to the server, and accepted.** Per document: the ciphertext and its size, which
leaks approximate ward size; the fingerprints in each version's header, which count the
devices with access without naming anyone; which fingerprint published when, and from
what address; which fingerprints hold a ward open at the same time; and, because a device
has one identity, which wards share a device. The server learns
no names or roles behind the fingerprints it sees come and go. The user guide says so
plainly.

**Known to anyone holding a document id, and accepted.** Reads are open, so a removed
member, or anyone who has held an invitation, can read what a head and a version show
without a key: the fingerprints, the current version's publisher and time, and the
ciphertext's size. That is a count of devices and a few timestamps, naming no one, and it
is accepted at this threat level.

**Availability.** The server going down denies *sharing and live editing*, not *use*.
Every member continues to open, edit and save their local file, and their commands replay
when the server returns. This is the property that decides the whole shape of the design.

## File format

A `.wardplanning` file is a plaintext JSON header followed by an encrypted payload. The
header is readable without a key so the app can identify the format, locate the reader's
entry, and check versions without decrypting anything.

**Framing.** The header is compact JSON on one line. A file is the header's bytes, one
`\n`, then the payload's bytes. Compact JSON escapes every newline inside it, so the first
`\n` is always the boundary, and the header stays readable in a text viewer. On the wire, a
version travels in this same framing, as the raw request or response body, and
`GET /documents/{id}/head` returns the header line as its body, with the publish time in a
response header (see *What the server is*). An update file is the same framing on disk,
after one signature line (see *Update files*).

**Header**

- format version, which starts at 1
- document id: 128 random bits generated by the app when the document is created, and
  never changed
- the version's number and writer (see *Which version wins*)
- payload nonce
- recipient entries, one per device and one per open invite: `{fingerprint, data key
  sealed to that X25519 public key}`

The header is a JSON object with the keys `format` (an integer), `document`, `number` (an
integer), `writer` (a fingerprint), `nonce`, and `recipients`, an array of objects with the
keys `fingerprint` and `sealedKey`. Every binary
value is base64url without padding: the document id is 16 bytes (22 characters), the nonce
24 bytes (32 characters), a fingerprint 16 bytes (22 characters), and a sealed key 80 bytes
(107 characters), a 32-byte data key plus `crypto_box_SEALBYTES`, which is 48.

**A deleted ward's final version** is an ordinary header with an empty `recipients` array
and a fresh `nonce`, as on any write, so a header has one shape and one parse; its body
ends at the header's `\n` with nothing after it, and the signed line's payload hash is
BLAKE2b-256 of zero bytes. Nothing can be written after it: its header names no signer, so
every `PUT` is refused, and so is a `POST` of the same id. A reader recognises
it by the empty `recipients`, before any payload rule applies (see *Who has access, changed
by two users*). No local file takes this form: the deleting device removes its copy, and
every other device keeps the copy it had.

The whole header is the associated data of the payload's AEAD, so anyone holding the data
key detects any change to it on decrypt. **The associated data is the header line's exact
stored bytes, without its `\n`, never a re-encoding.** A writer builds the header bytes once, nonce and
recipients included, and encrypts against them; a reader decrypts against the bytes it
read. No canonical JSON form is needed, because nothing is ever rebuilt from a parsed
header.

**Parsing is strict; a newer version is refused, never guessed at.** One format version,
in the header, covers the whole file: the header's fields, how the data key is sealed to
each device, and the payload inside. A reader accepts a file only when it knows that
version and finds every required field present and well formed. Tolerant parsing, which
skips what it does not recognise, mostly produces data read wrongly, so anything else is
refused whole. Any change to the header, the sealing, or the payload, such as a hybrid
post-quantum entry, is a new format version, and a reader refuses it before decrypting
anything.

**One thing no format version changes: a file opens with a one-line JSON header whose
`format` key is an integer.** A reader reads it first. A value above every version it knows is a newer format, which it reports as
such (see *When a newer app wrote the version on the server* below); a version it knows is
read by that version's reader, through its upgrade where it has one; anything else it
cannot read fails validation. Keeping that one key fixed is what lets a reader tell a newer
app's file from a broken one.

**The reader for a format version reads exactly what that version's `toJson` wrote.** A
field `toJson` leaves out when empty reads as empty, and that is the only optional kind;
every other field is required, and nothing is defaulted, coerced, or accepted in a second
shape. Since a reader only ever meets its own writer's output, a strict parse costs nothing
in practice, and it never guesses.

A new release that changes the payload raises the format version, and reads the previous
version's files in one of two ways. A release that only adds fields `toJson` leaves out
when empty needs nothing more: a previous-version payload lacks them, and they read as
empty. A release that renames, removes or reshapes a field carries a small upgrade from the
previous version to its own, run once when it first reads an older payload and tested like
any other code, before its strict reader. Each reader accepts one shape, and an older shape
reaches it only through a named upgrade. This concerns versions of the `.wardplanning`
format, not the 1.0 `.emergencyplan` files, which are not read at all. A missing or
malformed required field refuses the whole payload rather than reading part of it.

**When a newer app wrote the version on the server**, this app keeps the local copy it
has and **pushes nothing**, with a persistent notice: *This ward was saved by a newer
version of Ward Planning. Update to see the latest changes and share your work.* **Every
edit stays available** and is journalled and saved locally as usual, so users keep working
through an update; once updated, the app takes the server's version and replays the
journal like any other. The update notice offers the download from the server's latest
release, without the option to dismiss it while this state lasts. The state is checked
again on every head, so it lasts only while the server keeps presenting a version this app
cannot read. The server supports a format before any app writes it.

**The server address lives in the app; the document carries only its id.** A file handed
over on a USB stick still knows which document it is. The app supplies the server, from a
built-in address with an advanced override for testing and self-hosting. Moving the
service to a new domain is therefore an app release, and every existing document follows
without being rewritten. Releases are published on the server itself, so that release
reaches members only while the old address still answers; continuity keeps the domain
(see *If the server goes away*), and a move made after the old address is gone reaches
members as a release they install by hand.

The override is app-wide, and an invitation works only between apps using the same server:
joining looks the document id up on this app's own server. The app takes only the code from an invitation and looks the ward up on its own server,
so no invitation can send a new member to a server of an attacker's making at the one moment its
first download is taken as it stands (see *Threat model*). Testers and self-hosters set the override on every app that shares their wards.

**One id for the document's whole life.** The id names the local file, keys the local
record, and is bound into the header from the first save. The first push registers that
same id with the server, so nothing is renamed, re-keyed, or re-encrypted when the document
reaches it.

**Payload**

The document's JSON, compressed, encrypted with XChaCha20-Poly1305 under the data key, as
**one payload**: replay happens on the model, in a client that holds the data key, so one
payload serves it fully. One payload means one nonce, one version, and
one write. The compression is Qt's `qCompress`: a 4-byte big-endian uncompressed length
followed by a standard zlib stream, so a reader outside Qt drops the four bytes and
inflates the rest.

**Layout.** The decrypted, inflated payload is one JSON object:

```
{
  "ward":   { ... },
  "access": { "users": [ ... ], "invites": [ ... ], "formerKeys": [ ... ] },
  "landed": { "<fingerprint>": <sequence number>, ... },
  "device": { ... }
}
```

`ward` is the ward's content: families, teams, emergency assets, ministering,
the emergency in progress, the PDF dates, the ward and stake records, and the table of
address coordinates. `access` is the
access list (see *What the document carries*). `landed` maps each device's fingerprint to
its landed mark (see *The journal*). `device` is this device's own state. A local file and a
version on the server differ in that one part, each read strictly: a local file must carry
`device`, and a version must not, so a version that does is refused like any other invalid
version. Every field of each part - its JSON key, type and encoding - is specified in
`docs/FORMAT.md`, under the same format version as the header, and binary values are
base64url without padding, as everywhere else.

**Nonce.** 192 bits from `randombytes_buf`, drawn fresh on **every write** and derived
from nothing in the file. XChaCha20-Poly1305's extended nonce is wide enough that random
nonces are safe without a counter or any stored state, which is why the header carries no
counter for one to be built from. This matters more than it looks: the data key is
long-lived, so a repeated nonce would XOR two versions of the ward directory against each
other and expose the Poly1305 one-time key.

**The header and the access list are two views of the same set, and must match exactly**:
every recipient entry's fingerprint is computed from exactly one device's or invite's pair
of public keys in the access list, and every device and open invite in the access list has
exactly one entry. A version that fails
this is refused like any other invalid version. Only a bug or a tampered app could write
one, and an unattributable key must never sit in the header.

This is also why the access list carries public keys at all. The header holds a fingerprint
per recipient, and a fingerprint is a one-way hash, so nothing can be sealed to someone from
it. Writing any version after the first needs the devices' actual X25519 keys, and the
access list inside the ciphertext is the only place they are - which is exactly the place
the server cannot read or change.

**Former keys.** The access list also carries a hash of every data key the ward used before
its current one (32-byte BLAKE2b, personalised `wp-former-key`; see *Primitives*),
appended at each rotation.
A client takes a version only when it shares a key with the copy the client holds: the key
either is under, or any key either names among its former keys. So update files that cross
a rotation still converge: a version written under the key the other copy rotated away from
names nothing that copy is under, and shares the key that copy names as former. Keys are
held per ward, so a version of another ward does not descend. Only someone who held an
earlier key can name it, and the hashes travel only inside the encrypted payload, so the
server can neither forge a descendant nor learn them. The list grows by one entry per
rotation, a handful a year.

**Former keys are not content.** A write takes them from the version it builds on and
appends the old key's hash when it rotates, so they are never something a command sets and
never something a user is asked about. The landed marks (see *The journal*) are carried
the same way: every write takes them from the version it builds on, sets only its own
device's entry, and drops the entries of devices its access list no longer holds.

**How the access list changes.** Every write - a local save or a published version - seals
the data key to exactly the devices and open invites the access list holds, so a user an
admin removed loses their recipient entry at once. Nothing else adds a key. In particular a
client never seals to a key because the server mentioned it, which is what keeps a hostile
server from planting a device.

**Rotation belongs to publishing.** The version that reaches the server rotates the data key
when its access list has lost anyone the version it is built on sealed to: the new key goes
only to those remaining, and the old key's hash joins the former keys. A local save does
not rotate, because rotation exists so that a removed user cannot read versions written
after their removal, and a version is what reaches the server. Nobody else holds this
device's unpublished file.

That gives one invariant, and the descent check above rests on it: **the local file is under
the key of the last version this device took from, or gave to, the server.** So the versions
this device trusts are that one key, an incoming version under it is accepted directly, and
a later one is accepted because its former keys name it. Without this, an admin who removed
someone would hold a key of their own invention and could never again accept a version from
anyone else. The one exception is a device that has left, which keeps its file as it was
(see *Saving*).

A local save always writes the current document, with this device's state beside it. A
push that succeeds changes that state - the new base, the new key if it rotated, and the
journal trimmed by this device's mark - and is saved as any change is, so a command made
while the push was in flight stays in the file and the journal. A crash before that save
leaves the file under the key the push replaced, which is the lost-reply case and needs
nothing more: the next push meets a newer base, the fetch's landed mark trims the journal,
and the newer version names that key among its former keys.

Several access changes made while disconnected therefore rotate once, at the push that
carries them, rather than once each.

**Every write re-seals.** A save rebuilds every recipient entry from the access list rather
than carrying the old ones forward, so a sealed key that was written wrong, by a bug or a
tampered app, stops locking its owner out of every later version. Sealing a 32-byte key to
a handful of devices costs nothing worth saving.

**Fingerprints are at least 128 bits:** 16-byte BLAKE2b over the device's X25519 public
key followed by its Ed25519 verify key, personalised `wp-fingerprint` (see *Primitives*).
The server reproduces it, and the known-answer vectors pin it. A fingerprint is an identity handle,
not a shortened secret. Because it covers both keys, a device cannot keep its identity
while either key is swapped: a changed key is a different device.

**Post-quantum.** X25519 is exposed to harvest-now-decrypt-later, and hybrid
X25519 + ML-KEM-768 is now in production elsewhere. The exposure needs an attacker holding
the file today and a quantum computer later, against data with a few-year sensitivity
horizon, so this design stays classical. A hybrid entry can be added later as a new format
version, which every member's app picks up by updating.

**Compression before encryption** is safe here: there is no adaptive chosen-plaintext
channel, so CRIME-style attacks do not apply. It does leak approximate ward size to the
server, which is accepted.

**Primitives.** `crypto_box_seal` wraps the data key to an X25519 public key. Anonymous
sealed boxes mean adding someone needs nothing from the inviter's own key. Sealed boxes
use XSalsa20-Poly1305 internally, not the XChaCha20-Poly1305 of the payload; for a 32-byte
data key this is immaterial, but it is worth not mis-stating. `crypto_sign_detached`
(Ed25519) signs each write and each channel open, and `crypto_sign_verify_detached` checks
it; the signature is 64 bytes, 86 characters in base64url. Every BLAKE2b hash in this design is unkeyed, with a
zero salt; a named personalisation is that string zero-padded to 16 bytes in BLAKE2b's
parameter block, and where none is named it is all zeros.

**Library pin.** The facts in this paragraph were looked up on 2026-10-15. CVE-2025-69277
(`crypto_core_ed25519_is_valid_point` accepting points outside the main subgroup; fixed by
`ad3004e`, released in 1.0.20-stable and 1.0.21) does not affect any call this design
makes. The build requires 1.0.22 or later, the current release at that date, regardless.

## Identity

Each device holds an X25519 sealing keypair and an Ed25519 signing keypair, made at first
run and kept like SSH keys in local app data. A fingerprint is BLAKE2b over both public
keys. Within a ward, a user is named by a 128-bit user id their devices share.

## What the server is

A store of encrypted documents that tells the users holding one open when it changes, and
who else holds it open. Nothing about users.

It holds the current version of each ward. It reads the version's number from its header and
keeps a push only when that number is above the number it holds, so two users cannot both
write from the same starting point; no call asks for an earlier version, and none is kept.
The server keeps no counter of its own.

| Call | Who may | What |
|---|---|---|
| `POST /documents` | anyone | Stores the first version of a new document sent to it, under its client-made id, and refuses an id that already exists. Rate-limited by address. |
| `GET /documents/{id}/head` | anyone with the id | The header, and when it was published. |
| `GET /documents/{id}` | anyone with the id | The current version: header and blob. Ciphertext; unreadable without a key. |
| `PUT /documents/{id}` | a key holder | Kept only when the header's number is above the current one. Signed. |
| the live channel | a key holder | Open while the ward is open. Carries presence and version notices. |
| `GET /releases/latest` | anyone | The current app version per platform, with each installer's download address. |
| `GET /download` | anyone | A web page offering the installers, for people who do not have the app yet. |
| `GET /open` | anyone | The page an invitation link opens, the same for every invitation (see *Invites*). |
| `GET /installer/{platform}` | anyone | The platform's current installer, passed through so the join page can name its download. |

**Signed requests.** A write carries the signer's two public keys and an Ed25519 signature
over one UTF-8 line:

```
wardplanning-v1 <call> <document id> <header hash> <payload hash>
```

`<call>` is `create` for a `POST`, `push` for a `PUT`, `channel` for opening the live
channel, and `update` for an update file. The hashes are BLAKE2b-256 of the exact
bytes on either side of the body's first `\n`. **Every binary value on the wire is
base64url without padding, as in the header**: the document id in this line, in URLs and
in an invitation (22 characters), the hashes (43), the keys, the signature, and the
invite seed. `channel` signs `-` for the hashes it lacks, which no base64url value can be.
No field contains a space, so the line is unambiguous, simple to build on any server, and
readable in a log.

The server computes the signer's fingerprint from the keys exactly as clients do, and
accepts a `POST` or `PUT` only if that fingerprint is the header's `writer`, and a `PUT`
only if the *current* header names it too. There are no
sessions, no challenge, no registration, no token. The first version of a document is the
exception: anyone may create one, and the `POST` is accepted when the header it carries
names its signer. Opening the live channel carries the same signature, so only key holders
appear as present.

**Requests and answers.** Everything but the body rides in HTTP headers:

| Header | On | Holds |
|---|---|---|
| `Ward-Signer` | `POST` and `PUT` requests, and the request that opens the live channel | the signer's X25519 public key and Ed25519 verify key, joined by `.` |
| `Ward-Signature` | `POST` and `PUT` requests, and the request that opens the live channel | the Ed25519 signature of the signed line |
| `Ward-Published` | answers to `head` and `GET` | when the current version was published, ISO 8601 in UTC |

The current version's number and its publisher are the header's `number` and `writer`.

**A write is stored or it is not.** The server answers a success status when it stored the
write and an error status otherwise, and a read with the ward or `404` when it has none;
the client branches on nothing finer. Every write that is not answered as stored - an
error, or no answer - is settled by looking at the head, as below: a newer version is
replayed onto, a header without this device or a `404` is a removal (see *Everything else,
from the document*), and a head unchanged since the push is a fault, retried as anything
pending is (see *Saving*), with the user told once: *Your changes could not be shared right
now. They are saved here.* The server's own error codes are for its logs.

**An operation's outcome can be unknown.** A reply that never comes, a server that stops
answering, or an app closed too soon leaves the client not knowing whether an operation
landed, and nothing guarantees it will know soon. So while the outcome is unknown, the
device stays in a state that is correct whichever way it turns out, and any later look - a
head read, a fetch, a version notice, or the next start - settles it from the head. A
retry looks before it pushes again. Each operation leaves its outcome in the head:

| Operation | Settled by the head showing | While unknown |
|---|---|---|
| an edit | this device's landed mark covering its entries | it stays in the journal |
| creating a ward | the document | the ward works on this device |
| making an invite | the header naming the invite | no invitation is saved |
| a join | the header naming this device; naming neither it nor the invite means the invite was used or withdrawn | the ward is not opened |
| Leave or *Remove this device* | the header lacking this device | the ward is read-only for the session |
| deleting the ward | the header naming no one | the ward is read-only for the session |

A join, a Leave and a delete save nothing before they push, so one still unknown when the
app closes is looked at again only when the user repeats it (see *Settled*).

**Reads are open** to anyone who knows a document id, because the design never relied on
the server to protect content and the id is 128 random bits. A read limit by address stops
scraping. It is set so that every responder of a ward behind one shared address - a
church's or a home's network - can fetch each version as it lands during an emergency.

Removing a user is one write without their devices: the new header lacks them, so the
server refuses their next upload, closes their live channel, and their next head shows a
header they are not in.

## The live channel

A WebSocket at `/documents/{id}/channel` that the client opens when it opens a ward and
holds while the ward is open. The upgrade request carries `Ward-Signer` and
`Ward-Signature`, signed over the `channel` line. The server sends one kind of message, a
JSON text message `{"present":[...],"version":n}`: every fingerprint with a channel open to
the ward, the receiver's own among them, in base64url, and the current version's number. It
sends it to a channel when the channel opens, and to every channel when who is here changes
and when it stores a version. Each message is the whole state, so a client takes the list as
who is here and looks when the number is above the number of the version it holds.

- **Opening it answers with the current version.** The ward's object adds the socket and
  sends it the message in one step, so a version that landed while the client was away is
  fetched as for a notice, and every later version reaches it as a notice.
- **The client keeps it alive with a WebSocket ping frame every 30 seconds**, and treats a
  pong that does not arrive within 30 seconds as a closed channel. The platform answers
  pings itself, without waking the ward's object, and does not bill them.
- **The server learns that someone left when their last socket closes.** Each socket lasts
  until it closes, and a device with more than one, as when it opens a new socket before its
  old one has closed, is listed once. A device that vanishes without closing shows as present
  until the platform closes its socket.
- **Retrying the channel is how a disconnected client catches up.** While the ward is
  open, a closed channel is retried every 30 seconds and whenever whatever is pending is
  retried (see *Saving*), and the open's answer brings it current the moment it gets
  through.
- **An open that fails makes the client fetch the head**, as a `PUT` answered `403` or `404`
  does. The fetch settles a removal or a deleted ward; anything else waits for the next
  retry. A network that carries HTTP but blocks WebSockets leaves the ward not syncing,
  and each failed open's fetch still brings it current.

## Who is here

A client opens the live channel when it opens a ward, and the server's messages on it list
everyone there (see *The live channel*). A closed channel says they left.

Each client turns fingerprints into names through its own access list, so the display reads
"Alice Smith is also here" above the ward. A fingerprint the access list does not know shows as
a device that joined since this copy was last current, and resolves on the next version.
An open invite's fingerprint shows as *someone with Bob's invitation*, by its label, or *a
device invitation*; whoever holds it can already read the ward.

## Every edit is a version

A command applies to the open document, and the document is pushed as the next version
right away. The server broadcasts the new version's number to the other channels, and each
client fetches it and validates it completely before anything local changes.

**An incoming version is applied at once**, the way a shared document in a browser shows
someone else's typing as they type. A dialog standing open is not waited for: the user
may then be looking at a family somebody else just changed, and the command they confirm
conflicts and is handed back as a single line to redo. Applying versions at once keeps
the window for a conflict as short as the time the dialog stands open, and no longer.

Because a version can replace the document under any nested event loop - a dialog's
`exec()`, a message box - code holds ids and captured values across one, never pointers or
references into the document. A command is built from what was captured when its target
was chosen, and a target that no longer exists when it runs makes it conflict. The session
replaces a document's contents by assignment, so a reference to the document itself stays
valid across a version and a reference into it does not.

**So a connected ward's base is always current**, and that is what makes replay the
exception rather than the path. For a conflict, two users have to change the same thing
while one of them has it open in a dialog, or commit inside the gap between one version
landing on the server and the notice of it arriving at the other.

**It also keeps the cost of a conflict small while users work together.** The journal
empties as each push succeeds, so while connected, losing that race costs a redo of recent
work.
A journal long enough for abandoning it to hurt belongs to a device that has been
disconnected, which is also when nobody else is publishing.

A ward is small enough that sending the whole encrypted blob per edit costs nothing worth
designing around, and edits are rare enough that per-operation encrypted deltas would be a
protocol built for traffic that does not exist. This holds during an emergency too, when
several responders are logging attempts at once, and the design carries no bandwidth
estimate because none would change it.

**A download replaces nothing until it validates**, by these checks in this order:

1. The header's `format` is one this app reads; a newer one is the notice under *File
   format*.
2. The version does not rank below the version this device holds (see *Which version
   wins*); the same version is nothing new. Its number and writer are read from the header
   itself, never from a separate call.
   This comes before the next check so that a server restored to a version from before this
   device joined reads as older, not as the ward leaving this device.
3. The header names this device. One that names no recipient is a deleted ward (see *Who
   has access, changed by two users*), and one that names others but not this device is the
   ward no longer being this device's (see *Everything else, from the document*); neither is
   a fault, and both are recognised before anything is unsealed.
4. The data key unseals.
5. The payload decrypts and reads strictly as a version, without `device`.
6. The header matches the access list.
7. The version descends from one this device holds, which also refuses another ward's
   version served under this ward's id, since keys are held per ward.

For a join, step 3 asks that the header name the invite. For a first download - a join,
cleared app data, or an unreadable local file - steps 2 and 7 do not apply, since there is
nothing to compare against; that is the accepted first download under *Threat model*. An
update file is taken by these same checks (see *Update files*).

**A head that ranks below this device's copy is pushed over.** The device pushes its next
version, as it would after an edit, though its journal may be empty; that number is above
the head's, so the server keeps it when the head names this device. This is how a version taken from an update file with the server on, and a server
restored to versions older than members hold, reach the server again. A head from before
this device joined does not name it, so the server refuses this device's push; the head is
then unchanged, so the push is a fault, retried as anything pending is (see *Saving*),
until the push of a member the head names lands.

Any other failure keeps the local file untouched: the local file is the one copy that has
to survive a version nobody can read. The device keeps working on that copy and pushes
nothing while the head fails; see the accepted stall under *Threat model*.

**A ward is syncing** when this device is connected, which is while its live channel to the
ward is open, and in none of the states that stop its
pushes: a newer format on the server, a head that fails a check above, saves failing, a
push that faults, or a ward no longer this device's. The actions whose change must reach the
server - Leave and *Remove this device* - are offered only while the ward is syncing;
otherwise each shows the notice of what stops it, which is *Connect to the internet* only
when that is the cause. With the server turned off in *Settings*, no ward is syncing (see
*If the server goes away*).

## Which version wins

Every version's header carries its `number` and its `writer`, the fingerprint of the device
or open invite that wrote it. The header is the payload's associated data, so neither can
change without the payload failing to decrypt. **A version ranks above another when its
number is higher, or when the numbers are equal and its writer's fingerprint is higher**,
compared byte by byte. A device writes its next version at one above the number of the
version it holds, and takes a version only when it ranks above that one. The local file's
header names the version this device holds: the one it last took or wrote. Creating a ward
writes its version 1, by the creating device, so the first version that device sends is 2.

Two devices that write from the same version write the same number. The server keeps a push
only when its number is above the one it holds, so the first one kept wins there; the other
device fetches it, takes it, replays its journal and pushes the next number. Update files can
cross, so two versions of one number can both reach a device, and every device ranks them the
same way. Say Alice and Bob both send version 5, and Bob's fingerprint is higher:

- Alice opens Bob's 5. It ranks above her own 5, so she takes it; her changes are still in
  her journal and replay on top, and she sends 6.
- Bob opens Alice's 5. It ranks below his own, so it is set aside with *You already have a
  newer update*. Her changes reach him in her 6.
- Bob opens Alice's 6 and takes it. It was built on his 5, so its landed marks cover his
  changes, nothing of his replays, and both hold the same ward.

## Update files

**An update file is a version on disk**, carried between devices by email, a message, or
anything else that carries a file, so wards keep sharing once the server is gone. It is
the version a push would send - the header and a payload holding the ward, its access list
and the landed marks, with no `device` part - after one line holding the writer's signature
over its `update` line (see *What the server is*). It is named for the ward and the day, such
as `Tanglewood Ward 2026-11-08.wardupdate`. The server and update files carry the same
versions, ranked the same way, so a ward moves from one to the other with nothing
converted.

- **Sending.** *Send Update* is offered only while the server is turned off in *Settings*
  (see *If the server goes away*). It writes the next version as an update file in the `Ward
  Planning` folder in the user's Documents, where to-redo files go, in place of an update of
  that ward written the same day, and then shows a dialog: *Your update is ready. Attach it to
  an email or text to the other members so they get your changes.* Below that it lists every
  user of the ward but this device's own, each by name and with their email where they have
  one, with *Copy Emails*, shown while any listed user has an email, which copies every listed
  email, comma-separated, ready for an email's To line. When this device's user has other
  devices in the ward, a line names them, comma-separated: *Also open this update on your
  other devices: Phone, Tablet.* It shows the update file as an icon
  with its name, to drag into an email or message, with *Drag this into your email* beside
  it, and *Show in Folder*, which opens the folder holding it with the file selected, and
  *Done*. On a phone the platform's share sheet takes the drag's place. Each member sends to
  every other member; a device learns of others' changes only from versions that reach it. The written
  version becomes the one this device holds. Its journal entries stay until a version this
  device takes carries them, since a version written at the same time elsewhere can outrank
  it.
- **Changes to share.** With the server off, the app shows *You have changes to share*,
  with *Send Update*, while the journal holds entries above this device's own landed mark
  in the version it holds: changes that no version this device holds carries. Sending
  clears it, since the version written carries every entry. Taking a version that lacks
  some of this device's entries replays them on top, above that version's mark, so the
  notice shows again.
- **Receiving**, with the server on or off. Opening an update file - double-clicking it,
  *Open in* on a phone, or dropping it on the window, or *Open Update...* in the File menu -
  takes it as a fetch would, opening its ward first when another is open. The ward must be one this device holds,
  or the file is refused with *This update is for a ward this device does not have*, and the
  signature must verify against the verify key the access list this device holds gives the
  writer. A writer that list does not name is taken when it joined since this device's copy:
  the version is under this copy's data key or names it among its former keys, which only
  someone given that key or a later one can write, and the writer is not a recipient of the
  version this device holds, as a device or invite this device has itself removed since would
  be. Its signature is then checked against the verify key the version's own access list gives
  the writer, where it gives one; a new member's first version is written by its invite, which
  that list no longer holds, and the key alone vouches for it. So an update from a new member
  can be opened before the update from whoever invited them. Any other file from a writer
  the list does not name - someone removed, or an invitation already used or withdrawn - is
  refused with *This update is from a device that is not listed in Who Has Access.* The checks under *Every edit is a version* then apply, the journal is trimmed by this device's landed mark, and the rest replays on
  top. A file that does not rank above the version held is set aside with *You already have
  a newer update*. With the server on, the next look settles it as any look does: a head that ranks below the version
  taken is pushed over (see *Every edit is a version*), and one that ranks above it is taken.
- **Lost and out-of-order files cost nothing lasting.** Each version holds the whole ward,
  and a sender's next version carries everything its journal still holds.
- **Access travels the same way.** A removal rotates the key and seals the next version only
  to the devices that remain, so a removed device opens no later update file, and once the
  removal reaches a device, that device refuses the removed one's files. A version that does
  not name this device is the ward no longer being this device's, as from the server.

## The journal

Every command run in a ward this device holds, apart from Leave and *Remove this device*
(see *Saving*), is appended to its journal, and leaves the
journal when a push of this device's that the server keeps, or a version this device takes,
carries it. Content and access changes go into the same journal in the order they were
made, because they are the same kind of thing: an edit to one encrypted document. **The
journal holds this device's commands that it has not yet seen land**. With the server on,
the interface shows that changes are waiting while it holds any; with it off, it shows
*You have changes to share* for the entries no version this device holds carries (see
*Update files*).

**The journal lives inside the local file.** The local file's encrypted payload holds what
a pushed version holds - the ward, its access list and the landed marks - plus, under
`device`, the state that belongs to this device alone:

- the journal and its sequence counter
- the access list as of the last dismissed access notice, which the next notice is a diff
  against
- dismissals of the single-holder and single-admin notices
- whether the ward is no longer this device's, so a device reopened offline still knows
- the seed of each open invite this device made, and of the invite it joined through (see
  *Invites*)

The version this device holds is named by the local file's header (see *Which version
wins*).

A pushed version's payload holds the ward, its access list and the landed marks. In memory these are separate, so a push serialises the ward and
the local save writes the ward with the device's own state beside it; nothing is trimmed. One `QSaveFile` write
carries the document and its journal together, so a crash cannot leave one without the
other, and the journal is encrypted exactly as the ward is.

A journal entry is the command in its serialised form, the output of its `toJson`: what it
changes, the values it expects to find, the values it sets, and its description. So the
journal **reads as a list of what this user did**, and those descriptions become the
to-redo file when replay cannot finish. The journal holds what it saves: a command is
serialised once, when it enters the journal, and every later save writes the stored entry
as it is. Replay rebuilds each command with `fromJson`.

**A description is a heading and a line per value set**, so it says what to do again:

> Smith family
> - Bob, phone: 555-2222
> - address: 12 Elm St

Names are resolved at construction and stored with the entry, so a description stays right
after the family is renamed or deleted. Each kind of field renders its own line, and each
line passes through `tr()` as a unit. The undo menu shows the heading; the to-redo file
holds the heading and its lines, with long values such as a special-needs note in full.

**A command is immutable once constructed.** Its start condition, its result and its
description are all fixed by the constructor; `execute` takes the document and leaves the
command alone, and an undoable command's `inverse` builds a new command rather than changing this one. This is the property that makes replay safe, and it
is a constraint on commands rather than machinery around them: a command that read the
document inside `execute` to remember what it was replacing would have that memory
overwritten by the very version it is being replayed onto, and would then write a stale
directory over the other user's work without noticing. The two imports take their previous
state at construction for this reason.

**The start condition is what the user saw.** An edit captures the values it will change
when its target is chosen: when the panel or dialog opens, or when the user picks a
different target inside it, which is also when it shows that target's current values. The
command is built from those, rather than from the document re-read when the user confirms.
An incoming version may change the same thing while the dialog stands open; the confirm
then conflicts and is handed back, and the other change stands. Every write that follows a
dialog's `exec()` is such an edit.

**A start condition covers exactly what the command changes.** An update command is built
from the difference between what the edit opened with and what it saved, and holds the
before and after of the changed fields only. The fields are typed per command:
`UpdateFamilyCommand` holds an optional address change, an optional note change and a
change per member keyed by `PersonId`. Each field it holds is judged on its own: one
still at its before value is set, one already at its after value is left, and one at
anything else makes the whole command a conflict that touches nothing. A command whose
fields are all already at their after values is the result-already-holds case. Two users
editing different members of one family both apply, and a family edit never meets a
geocode, which writes the table of address coordinates instead (see *Saving*).

The same holds one level down. A member change is per field - name, gender, phones, email,
birthday, callings, parent flag, units, special-need note, note - each judged on its own. A
member added carries the whole new `Person`, and its result holds if that `PersonId` is
already there; a member removed carries the person as last seen, and every field of that
is its start condition, so an edit to that member since makes the removal conflict, and
its undo re-adds exactly what it removed. Even a phone change blocks it: the remover was
looking at the old phone, and being told someone changed that person first costs a redo.
Its result holds if they are already gone. **Every removal of content takes this shape**
(an access-list removal takes a user whatever they hold by then; see *Who has access,
changed by two users*): a member, a
family (by a delete or an import), a team, an asset, a task and a contact attempt
are each held as last seen, which is the removal's start condition, so a change to the
thing since makes the removal conflict, it being gone already means the result holds, and
the undo re-adds exactly what was removed, with the places that held it restored as
*References stay whole* says. Members are matched by `PersonId`, and their order is not part of
any start condition.

Every update command takes this shape, not only the family's. Single values - a name, a
leader - are per field. Sets - a team's members, an asset's people - are held as the ids
added and the ids removed: an addition is
done if the id is present, a removal if it is absent, so two users adding different
members to one team both apply.

**References stay whole.** Teams, assets, ministering groups and districts, and open
tasks' assignments refer to people, families and teams by id, and replay keeps every such
id pointing at something that exists:

- **Any value a command writes that names a person, family or team includes in its start
  condition that the id exists**, whether a set addition, a leader or an assignee. Adding
  Bob to a team, or assigning him a task, replayed after Bob was removed, conflicts, and so
  does any task edit that leaves the task open with Bob still its assignee. Reopening a task
  whose assignee the ward no longer holds reopens it unassigned. A
  response's contact attempts, the family a task is for, and a resolved task's assignee are
  the exception: they are its log, keep the ids and names they were made with, and take no
  such condition (see below).
- **A removal takes what it removes out of every place that holds it when it runs.**
  Removing a member, deleting a family, and an import's removals all use one cleanup
  routine. It takes each removed person out of every team, asset and ministering group
  that holds them, clears any leader or presidency role they hold, and unassigns every
  open task assigned to them, since that work still needs someone; a removed family it
  also takes out of every ministering group that holds it. Deleting a team unassigns every
  open task assigned to that team the same way. A resolved task keeps its assignee.
  The cleanup works from the removed ids against the version in front of it, so it ends
  the same whatever has landed in between, and it leaves no reference behind.
- **Undoing a removal restores the places the user saw.** The command also holds the
  places the cleanup found when the user made it, for its undo only. The undo puts the
  removed thing back, then restores each of those places that still stands as the
  removal left it: the team, asset, group or district is still there, the leader or
  presidency role is still empty, the task is still there and unassigned. It leaves the
  rest as they stand, and it puts back only people the document still holds. Each command
  holds one cleanup for the people it removes and one for the people it adds, applies the
  first and restores the second once, after its own changes to families have landed, and
  its undo swaps the two.
- **A leader is a member.** A team edit conflicts when the team it would leave has a leader
  who is not one of its members. So a leader change to someone off the team conflicts, and
  so does a removal replayed after someone made that person leader, which is handed back as
  two users disagreeing about their place on the team. Removing the leader from the members
  also clears the leader, holding the leader's before value, worked out at construction, so
  that edit applies.

A removal replayed after someone added the person to another team or assigned them a
task takes them out of that place too, and its undo does not put them back there, since
the remover never saw it.

A response's contact attempts and tasks are the log of what happened during it. Each
names what it involves by id and by name as it stood when the entry was written: an
attempt its family and the person reached, a task its family, and an assignment its
assignee, person or team. The views and the report show those names, so the log reads as
it happened, and a family, person or team removed later is still named; the report heads
each family still in the ward by its name there, over its address. A rename during
the emergency shows only in entries written after it. The ids are for the live views:
notify reads the assignee's contact details, and the map's status is per family. The
log leaves the document when the emergency ends, as its summary report (see *The record of
an emergency*).

Online the journal is almost always empty: a command enters it and leaves it as the push
succeeds. Offline it grows, and it survives closing the app, which is what makes a week of
disconnected work no different from a second of it.

**The ward records what each device has landed.** Each journal entry takes this device's
next sequence number, from a counter kept with the journal. The ward's payload carries a
map from device fingerprint to the highest sequence number that version includes, and a
push or an update file sets this device's entry to the last sequence number its journal
has given an entry. On any fetch, whoever published
it, the device drops the journal entries at or below its own mark and replays the rest.
One rule covers a push that succeeds, a push whose answer never arrived, one followed by
someone else's push before this device hears of it, and the app closed in between. One
push is in flight at a time, so a command made while it is in flight sits above the mark
and goes out with the next.

On taking any version, the device sets its counter to the larger of the counter and its
own mark in that version, so new entries always number above anything that landed, even
for a device starting over from a first download. A device that cannot read
its local file, but whose fingerprint the head still names, downloads the current version
as itself and starts with an empty journal; whatever the unreadable journal held is lost.
Cannot read means the bytes were read and failed to open; a failure to read them at all is
a fault, retried, and never overwrites the file.

**Every write is a command, and making it so is the core of this work**, because a write
that is not a command cannot replay. That covers the directory's edits and imports,
ministering, the emergency response and the access list. In particular:

- **Deleting a family** is a command, carrying the same cleanup as an import's removal.
- **A ward holds at most one emergency in progress.** Starting one while one is in progress
  does nothing. Ending saves the summary report and then removes it (see *The record of an
  emergency*).
- **A family's contact status is the outcome of an attempt.** A contact attempt may carry
  an outcome, OK or Unable to Reach; the two buttons each add an attempt carrying theirs,
  and a family's status is the outcome of its latest attempt that has one, or Not Contacted
  when none does. Latest means the greatest timestamp, ties broken by the attempt's id. A
  command inserts an attempt at its place in that order, most recent first, as
  `CODING_STYLE.md` asks of embedded child objects, and a task likewise by when it was
  created, ties broken by its id. So the stored order is the displayed order whatever order
  replay lands them in, the same attempts always make an equal list, and a family's status
  is its first attempt that has an outcome. Timestamps come from each device's clock, so a
  wrong clock can show an older outcome as current; every attempt stays in the history, and
  this is accepted. An attempt's method and who are optional: a button press gives only
  its outcome and time, shown as *Marked OK* or *Marked Unable to Reach*, while the contact
  dialog fills in both. Needs Help still comes first while a family has unresolved tasks,
  whatever its latest outcome.
- **The response lives only in the document.** The emergency in progress is read from the
  document, and every change to it goes through a command. Starting an emergency is one
  command that adds it. It holds its contact attempts and its tasks, each carrying the id of
  the family it is about, so a command that writes to it needs only that an emergency is in
  progress, and a family with no attempt or task reads as Not Contacted. Statistics -
  the progress bar and the report - count every directory family, and every family no
  longer in the directory that an attempt or task names, by one rule, so the two agree when
  the emergency ends. The report tallies an attempt with
  no method as a status mark, on its own line.
- **The emergency response's changes are these commands:**

  | Command | Covers | On replay |
  |---|---|---|
  | `StartEmergency` | start | never conflicts; result holds if an emergency is in progress |
  | `EndEmergency` | end, removing the response once its report is saved | conflicts if the response differs from what the report holds; result holds if already gone |
  | `RestoreEmergency` | the inverse of `EndEmergency`, adding the response back as it was removed | result holds if the emergency in progress equals it; conflicts if a different one is in progress |
  | `AddContactAttempt` | logging a contact, and the OK and Unable to Reach buttons | an addition |
  | `DeleteContactAttempt` | the inverse of `AddContactAttempt`, which is how an attempt is undone | result holds if already gone |
  | `AddTask` | adding a task | an addition |
  | `UpdateTask` | the task dialog, resolve, reopen, assign, unassign, notify | per value, as `UpdateFamilyCommand` |
  | `DeleteTask` | removing a task | as last seen; result holds if already gone |
  | `AddTaskCategory` | adding a category | result holds if present |

  `UpdateTask` holds typed optional changes, each with its before and after, to four
  values: category, description, assignment (assignee, notes and notification as one
  value), and resolution (resolved, notes and time as one value, the time fixed at
  construction). A change of assignee sets the notification to none, since the new
  assignee has not been told.
- **The access list** is new in its entirety. Invite, remove a user, remove a device,
  withdraw an invite, set a role, set your name and email, rename this device and leave are
  each a command, which is what lets an access
  change replay like any other. Join is a command too, run once by the joining device under
  the invite's key, and refused with *This invite has been used or withdrawn* when the
  current header no longer names the invite.
- **Commands serialise.** Every command has `toJson` and `fromJson` through a type
  registry, so a journal entry reaches disk and comes back as the command it was; every
  `UndoableCommand` has an `inverse` in place of an undo; and every command is saved as it is made,
  so nothing is ever unsaved and the app has no unsaved state to track.
- **The update check**: on start, with the server on, the app reads the server's
  `GET /releases/latest` and, when it lists a later release for the platform, asks *Ward
  Planning 2.0.2 is available. Update now?* with *Update Now* and *Later*. *Update Now*
  downloads the release's installer behind a progress bar, starts it, and closes the app;
  the installer, run without its wizard, installs over the installed copy once the app has
  closed and starts the app again. *Later* leaves the question for the next start.
  Installers are published where `releases.json` points; the server lists them, serves the
  download page, and passes the Windows one through for the page an invitation link opens.
  **The Windows installer is unsigned**, so a first install from a browser meets the
  *Windows protected your PC* step the invitation message and that page describe (see
  *Invites*). **A release is stated once**, as its entry in the server's `releases.json`:
  its version, which people read, and its number, which counts the releases, each one above
  the last. The build takes both from that file, and the running app and the installer
  take them from the build. A release is later than the running app when its number is
  higher; the version orders nothing, so a server pointed back at an earlier release offers
  it to no one.
- **The app is named Ward Planning** in every name a user or the system sees. The installer
  upgrades the old install in place. App data and the tile cache follow the name, so both
  move; nothing is carried over from the old directories (see *Earlier versions*), and the
  tile cache refills as maps are viewed. The file types registered with the system are
  `.wardinvite` and `.wardupdate` (see *Receiving an invitation*).
- **Receiving an invitation**: opening a `.wardinvite` file, and the instance lock that
  hands an invitation to the app already running (see *Receiving an invitation*).
- **`docs/FORMAT.md` is new**, written with the code since the models change in this work.
  It specifies every field of the payload, `device` included, and changes in the same
  commit as any `toJson` it describes; a release that changes it raises the format version,
  as under *File format*.
- **The user guide is rewritten** for wards, *Who has access* and invites, in the words
  under *Words the user sees*, and carries the statements this design promises it makes:
  what the server and anyone holding a document id can see, and that roles are a convention
  among honest clients, not a security measure. The project's other docs change with the
  code they describe.
- **The special-needs dialog becomes one "Special Need" dialog.** Opened on an existing
  need, its person is locked; opened from empty space, picking a person fills in that
  person's current note, and that is when its start condition is taken.

**Automatic updates are the one exception, and stay out of the journal.** Geocoding and
ward and stake lookup produce derived data: an address in, coordinates out. A result is
recomputable by definition and is never a user's work to redo, so putting "set
coordinates for 12 Elm St" in the list of what this user did would describe
something they did not do and cannot retype - and under one-conflict-abandons-the-replay, a
stale result could throw away work they did do. So an automatic result applies to the
document and pushes like anything else, and if that push loses it is simply not in the
replayed document, and the batch that runs after the replay computes it again (see
*Saving*).

## Replay

**A command replays onto the current version, or it is handed back to the user.** This
is the whole answer to two users working at once, and there is no second mechanism.

**It applies to every change a user makes.** Editing a family, recording a contact attempt,
importing a directory, inviting someone, removing a user, changing a role: all of them are
commands, all of them enter the journal, and all of them replay by the one rule. Who may
read the ward lives in the same encrypted payload as the ward itself, so a change to it is
a change to the document and needs no path of its own. The join is a command in the joining
device's journal too, signed by the invite's key, so a join that loses runs again on top
of the winner (see *Invites*). Two writes take a path of their own, each described where it
lives: automatic updates, which are derived data and stay out of the journal (see *The
journal*); and Leave with *Remove this device*, which never touch the open document (see
*Saving*).

The model is `git rebase`: the journal is a run of commits, the server's version is the new
base, and each command is replayed onto it rather than two finished states being compared.
A command that cannot replay is a conflict handed to the user, as a rebase hands one to
whoever started it.

**An empty journal fast-forwards.** With nothing to replay, the device takes the server's
version as it stands, saves it locally, and pushes nothing, as a rebase with no local
commits moves the branch and writes no commit.

**A command runs the same way the first time and on replay.** Whether the user has just
confirmed it or the journal is replaying it onto a newer version, `execute` answers one
question about the version in front of it:

```
enum class CommandOutcome { Applied, Conflicted };
CommandOutcome execute(Document& document) const;
```

A conflict the first time it runs is a dialog that stood open while someone else changed
the same thing. It is handed back as the one line to redo, and nothing enters the journal.

- **Its start condition holds** - the values it saw are still there. It applies, and
  answers `Applied`.
- **Its result already holds** - the user it would remove is gone, the role it would set
  is already set, the note already reads what it was going to say. There is nothing to do,
  and it still answers `Applied`.
- **Anything else.** The ground moved, and it answers `Conflicted` without touching the
  document.

Two outcomes rather than three, because nothing downstream distinguishes a command that
applied from one that found its work done: both carry on, and only a conflict stops things.
What "already done" means belongs inside the command, which is the only thing that knows.

**The second case is the one merge rule this design keeps.** It is "both sides made the
same change, so take it", which discards nothing: both users wanted the same end state and
one got there first, so no intent is lost.

**Replay also runs the app's own refusals.** A command is not offered when the app would
not allow it, and replay asks the same questions of the document in front of it, because
a command made when a rule allowed it can arrive where the rule does not. The rules:

- The only admin cannot step down, and cannot leave while others remain.
- A leave made while others remained cannot land where its user is now the only one: *You
  are now the only user, so leaving would delete Tanglewood Ward.*
- A user cannot remove their last device: *To stop using this ward, use Leave*, so Leave's
  rules apply.
- A member cannot add users, remove users, set roles or withdraw someone else's invite.
- Anyone, admins included, uses *Remove device* only on their own devices; removing a user
  takes all of that user's.
- A user cannot Remove themselves; Leave is how they go.
- A device renames only itself, and sets the name and email only of its own user.

These are refusals rather than start conditions because what changed is somebody else's
entry. When a step-down replays onto a ward whose other admin has left, the stepping-down
admin's own role is untouched, so its start condition matches; a start condition should
not be reaching into another user's entry to notice.

A refusal is asked before a command runs: the app offers an action only when its rule
allows it, and replay asks the same rule of the version in front of it. Only access-list
commands have rules, and a rule asks about this device's user in the version in front of
it, so a removal made offline by an admin who is demoted before it replays is refused with
the member's wording. The first
run asks too, because a dialog standing open can become refused, as it can become a
conflict.

A refusal stops the replay as a conflict does, and **the user is told what stopped it**:
either that the ward changed first, or the same wording the app would have given had they
tried the operation just now. The difference decides what they do next. "Someone changed
this, do it again" sends them to redo work that will be refused again, while "you are the
only admin" sends them to promote somebody first, which is the thing that actually unblocks
them.

**One conflict abandons the whole replay.** The client takes the server's version as it
stands, writes the journal's descriptions to a to-redo file, empties the journal, and tells
the user their changes need doing again and where the file is. It does not apply the
commands that would have fitted. The next command starts a fresh journal and pushes as
usual.

This is the one place the design chooses the simpler behaviour over the more capable one,
and it is worth saying why. Most of the time one user is editing and nobody else is
there; the rest of the time everyone connected sees each other and sees each change as it
lands, so a conflict needs two users touching the same thing at the same time. The case
where a journal grows long enough for this to cost real work is an emergency with the
network down, and there the work is additive: contact attempts, tasks and new responses are
new elements with their own ids, so they replay onto anything. What is left is a short list
a user retypes.

Applying part of a journal would buy that user a few fewer lines to retype, in exchange
for a paused-replay state the app has to hold and survive being closed in, and for versions
on the server that are half of what somebody meant. **Every version is either a clean
replay of one user's whole intent, or untouched by it.**

Then the result is pushed. If that push also loses, the journal replays again on the newer
version, which is the ordinary case of two users working in the same minute.

**The to-redo file is what the user works from.** It is plain text: what stopped the
replay at the top (that the ward changed first, or the rule's wording), then the abandoned
journal's descriptions in their own sequence, each a heading and its lines, with the one
that clashed marked. The app writes it to a `Ward Planning` folder in the user's Documents
as `To redo - <ward name> - <yyyy-MM-dd HH.mm>.txt`, and the message that tells the user
names the file and offers *Open*. Each abandonment writes its own file, and a name already
taken gets ` (2)`, ` (3)` and so on before `.txt`. Once written, the file is the user's to
keep or delete. It holds descriptions, not commands, because nothing replays it. Nothing
is settled by choosing a side, and nothing is silently dropped - the work is still
described for as long as they keep the file.

**Why replay rather than reconciling two versions.** A command says what someone meant to
do, so replaying it produces the current ward plus work a user recognises. Comparing two
finished versions field by field is the merge rather than the rebase: it produces a third
state nobody authored and nobody can check, and it needs a rule for every pair of shapes in
the document. Replay needs the one rule above, and what makes it safe is a command knowing
what it saw.

**An emergency needs no special case.** A ward holds at most one emergency in progress, and
a start while one is in progress does nothing, so two responders who each started one while
disconnected end up in one emergency, named by whichever start reached the ward first and
holding both responders' attempts and tasks. Several responders working offline each
journal `AddContactAttempt` entries, which are additions too, and the whole journal replays.
Marking a family OK or Unable to Reach adds an attempt as well, so two responders who mark
the same family differently both land, and the family shows the later outcome with both in
its history. An attempt or task names no emergency, only the one in progress, so a responder
offline while one emergency ends and another starts lands their old attempts in the new one
on reconnecting; that takes an end, a new start and an offline responder at once, and is
accepted.

**Ending an emergency turns it into its report.** Ending asks where to save the summary
report first. Then, with no event loop between, it reads the emergency in progress, writes the
report from it, and runs `EndEmergency`, which removes the response and holds it as the
report was written from. If the response is gone by then, ended by someone else while the
dialog stood open, there is nothing to end and the user is told so. A version that changed the response in the meantime makes the end
conflict, and the coordinator ends it again with a report that includes the change, so the
report of the end that removes a response holds everything in it. A change replayed onto a response that has ended conflicts,
which is accepted under *Settled*.

**While the network is down, responders cannot see each other's work.** The server relays
nothing it cannot reach, and each device holds its own partial picture until connectivity
returns. Cell data and tethering often survive when home internet does not, and ward
emergency plans already assume radios and runners for coordination. Peer-to-peer sync over
a local network would genuinely close the gap and is a substantial subsystem of its own; it
is named here as possible future work rather than folded in.

Any responder can work any family. Contact attempts, outcomes, tasks and responses are all
additions, so two responders reaching the same family both land. Task edits are the
exception: two users setting the same value of a task differently is a conflict, which is
the right answer for a real disagreement, while changes to different values both apply.

## Imports

An import is one command, and **it follows the same rule as every other: its start
condition covers exactly what it changes.** At construction it works out every change it
will make, each with its before and after:

- **A ward directory import**: the families it adds, updates and removes; for each removed
  family, its cleanup (see *References stay whole*); the directory PDF date; and the ward record, created if missing,
  whose result holds if one is already there.
- **A ministering import**: its organisation's districts and groups, the families it adds
  or updates, and the ministering PDF date. The districts and groups are held as one value,
  the organisation's whole collection before and after, because the parser gives every
  group and district a new id on each import, so a comparison by id would find every one
  removed and added anyway. Only this import creates or rearranges them; the cleanup of a
  removed member also changes them, and a cleanup or another ministering import landing
  in the meantime makes the import conflict. The people and families its groups refer to
  follow *References stay whole*. When the directory is the newer source - the ministering
  PDF is older than the directory's, or has no date once a directory is imported - a family
  or person the import cannot match is not added, and the import leaves them out of the
  groups and districts it builds: an older PDF naming someone the newer directory does not
  list is out of date about them.

A family an import updates is held at the same typed level as `UpdateFamilyCommand` -
address, and a change per member keyed by `PersonId` - and only for families
that actually differ. The import service builds merged families, and the command compares
them with the existing ones field by field, holding only what differs. How the imports
match families and members, and which fields a ministering import fills, is settled during
implementation (see *Settled*).
**An import never changes a note or a person's special-need note**, which are the app's own
and which no PDF carries.

Both imports work all of this out at construction. An import then conflicts only with an edit to something it also changes. A
family someone else added in the meantime is not among the ones it removes, so it survives.
The inverse is the same changes swapped, so undoing an import restores the memberships its
cleanup removed that still stand, as for any removal (see *References stay whole*).

Its journal entry is the largest the journal holds, which is why **what the user reads is
one line, not the entry.** The command carries the name of the file it read, so that line
names what to do again:

> Import the ward directory from `Tanglewood.pdf`.

## What the document carries

The access list inside the payload names everyone who may read the ward, and carries each
device's public keys, because those are what the data key is sealed to. In outline, with
each field's key and encoding in `docs/FORMAT.md`:

```
access:
  users:
    - id: <user id>
      name: "Alice Smith"
      email: "alice@example.com"   (empty when she gave none)
      role: admin | member
      devices:
        - { name: "Laptop", publicKey, verifyKey }
        - { name: "Pixel 8", publicKey, verifyKey }
  invites:
    - { for: device | user, maker: <user id>, role and label: "Bob" (user invites only), publicKey, verifyKey }
  formerKeys: [...]
```

The header names one recipient per key: every device, and every open invite. Header and
access list must agree exactly, except in a deleted ward's final version, whose header
names no recipient and which carries no payload. The server sees fingerprints only.

**User ids** are 128 random bits, made when someone creates a ward or joins it through
*Add a user*, so they are per ward and distinct from the directory's `PersonId`, which
names a ward member. A device joining through an *Add a device* invite takes the inviter's
user id, name, email and role; one joining
through an *Add a user* invite makes a new user with the name and email it gives. A user invite's
`label` is who the inviter made it for, so open invites can be told apart in the list; it
is not carried onto the user. A device invite has no label and shows as *a device for* its
maker's name: every open device invite a user made joins as one of that user's devices, so
any of them serves any of their devices.

**Roles are a convention among honest clients** (see *Threat model*): admins add and remove
users, and everyone adds and removes their own devices.

## Who has access, changed by two users

An access change is a command like any other and replays like one. Two admins removing
different users both apply. Two admins removing the same user: the second finds its
intent already satisfied and there is nothing to do. A removal names the user by id and
takes their whole entry, whatever devices it holds by then, and every invite they have
made by then, since the intent is that this person is out; a device the user added or an
invite they made in the meantime goes with them, and the removal conflicts with neither. Two
role changes to one user both apply, and the later one stands.

Mutual removal needs no rule of its own: if two admins remove each other while offline,
whoever pushes first stands, and the other's write is refused because the current header no
longer names them. They learn the ward is no longer theirs, and their own pending removal
stops mattering. A ward cannot be emptied by two users leaving at once.

Leaving needs the server, since the version without you must be held there before your
copy changes (see *Saving*).

**The last user's Leave deletes the ward.** Leave is one command: it takes its user out of
the access list, with their devices and every invite they made. When no one remains, the
version it writes has an empty access list, and that is a deleted ward (see *File
format*): its header names no recipient, and it carries no payload, since no one is left
to read one. It is how a throwaway ward is removed. When the user is the only one, the
confirmation says so: *You are the only user of Tanglewood Ward. Leaving deletes it: it
stops being shared and is removed from this device, and any other device of yours will
offer to remove it too.* **Delete ward** / Cancel.

An empty access list comes only this way: a user cannot remove their own last device, and
removing others always leaves the admin who removed them. On replay the existing rules
decide. A Leave confirmed as a deletion that replays where another user has since joined
is refused by the last-admin rule when the newcomer is a member, and otherwise leaves the
ward to them. A Leave made while others remained is refused where its user is now the only
one, so no ward is deleted by a leave that did not ask to delete it.

A head with no recipients is a deleted ward. The device that deleted it removes its copy
at once, the one exception to a Leave saving the copy it had; every other device holding
the ward is in the no-longer-yours state, as with any head that leaves a device out. The
server keeps the empty version until the pruning rule under
*Open points* clears it, so no delete call is needed.

An invite made on one device and a join landing on another are different commands and cross
without troubling anyone.

## Invites

An invite is a one-time bearer key. Its 32-byte seed yields both of its keypairs through
`crypto_kdf_derive_from_key` with context `wpinvite` and 32-byte subkeys: subkey 1 is the
seed for `crypto_box_seed_keypair`, and subkey 2 the seed for `crypto_sign_seed_keypair`.

1. **Add a device** or **Add a user** (admins only for the latter) generates an invite
   keypair from a random 32-byte seed, writes a new version whose header seals the data key
   to it, with an `invites` entry saying what it is for, and pushes it. *Add a user* first
   asks who the invite is for, and makes nothing until that is answered; the answer is the
   invite's `label`. A *Make them an admin* checkbox, off by default, sets the invite's
   role, which the joiner takes. An invite keeps the role it was made with, even if its
   maker is later demoted; an admin can withdraw any invite. With the server on, both are
   offered only while the ward is syncing (see *Every edit is a version*), and the
   invitation is saved only once that version is on the server, so the join's push meets a
   header that names the invite. With the server off, the invitation is saved at once, and
   the invite, a journal entry like any edit, brings up *You have changes to share* (see
   *Update files*); the update the inviter sends lets the other members' versions keep the
   invite open until the new member's join reaches them.

   **With the server on, the invitation is a link**,
   `https://<server>/open#<document id>.<seed>.<ward name>`, given once the version naming the invite is
   on the server, in a dialog that speaks to the inviting user - *Your invitation for Bob is
   ready. Send Bob this message, by email or text:* - over the message to pass on, set apart
   in a box with *Copy Message*: *Alice Smith is sharing Tanglewood Ward with you in
   Ward Planning. Click to open it:* and the link. *Copy Message* copies it both as plain text
   and as rich text in which the link is a link, so pasted into an email it arrives clickable
   and whole, and pasted into a text message it is the words. A browser keeps what follows the `#` to itself, so
   the server serves one join page for every invitation, and no request to it carries a seed.
   The ward's name, percent-encoded, is there for the person to read and decides nothing:
   the page greets with it, *Tanglewood Ward has been shared with you in Ward Planning.*,
   over one button, *Download Ward Planning for Windows*, and, large beneath it, *After you
   click, this page shows what to do next.* People click the download and read nothing else
   first, so the steps come after the click: it starts the download and turns the page over
   to *Next, in Chrome:* and the steps. The
   steps are those of the browser the page is open in: what Edge, Chrome or Firefox says
   about an installer it does not know, then what Windows says, in the words each showed for
   this installer, and what to click; any other browser gets the same steps in general words.
   The page's script names the installer's download after the ward and the invitation,
   `WardPlanning-Tanglewood-<document id>.<seed>.exe`, with the letters and digits of the
   ward's name less a closing *Ward*; a link whose invitation does not read, as
   one cut short in an email, gets *This invitation link is not complete. Ask the sender to
   send it again.* on the page in place of a download. The installer reads the invitation
   from its own file name and leaves it in the app's local data, as the file `invitation`.
   Where this same version of Ward Planning is installed already, it then starts the app
   and installs nothing; otherwise it installs, for the current Windows user, and offers to
   start the app. Each time the app starts with no file to open, it looks for that waiting
   invitation, and removes it once the user's name is known and a window has the
   invitation; a launch that finds Ward Planning already running hands the invitation to
   it. So the invitation is opened by whichever start of the app first gets that far,
   whether the installer's or one the user makes later. The app fetches the ward's current
   version from the server, reads it with the invite's keys, and asks *Open Tanglewood
   Ward on this computer?* as for an invitation file. Whoever holds the link can join, as whoever holds an
   invitation file can. For another of the user's own devices the dialog says *Your
   invitation is ready. Open this link on your other device:* over the link.

   Carrying the invitation in the installer's file name is how Windows receives a link. A
   Mac's installer and a phone's store carry nothing from the page, so those apps receive
   the link itself, registered to open in the app.

   **With the server off, the invitation is a small file**, such as `Tanglewood Ward - for Bob.wardinvite`: one
   line of JSON holding its own `format` integer and the seed, then the version that opened
   the invite, in a ward file's framing, whose header names the ward; an app that meets a higher
   `format` shows the newer-version notice, as for a ward file (see *File format*). The app
   saves it where the user chooses, then shows a dialog that speaks to the inviting user -
   *Your invitation for Bob is ready. Attach it to an email or text to Bob, with this message:* -
   over the short message to go with it, set apart in a box since it is the invited person's to
   read, with *Copy Message*, and the invitation as an icon with its name, to drag into an email
   or message, with *Drag this into your email* beside it, *Show in Folder*, which opens the folder holding it with the
   file selected, and *Done*. On a phone the platform's share sheet takes the drag's place.
   The user attaches it to an email, copies it onto a stick or sends it in a text. The message:

   > Alice Smith is sharing Tanglewood Ward with you in Ward Planning.
   >
   > 1. Download Ward Planning from https://<server>/download and run the installer.
   > 2. If Windows says "Windows protected your PC", click More info, then Run anyway.
   > 3. Open the attached invitation.

   The second step is there while the installer is unsigned, which is when Windows gives that
   warning.

   The file's download link carries no secret, and the join page a link opens is the same for
   every invitation, its seed read only in the browser. The user sends the link or the file
   by any channel they trust with it.

   The device that made the invite keeps its seed in its device-local state, saved with the
   invite before the push, for as long as the access list it holds names that invite. So
   *Save invitation* on the open invite in *Who has access* gives the invitation again on
   that device. With the server on, it shows the link again, once the server is seen to hold
   a version naming the invite, which only happens while the ward is syncing; with the server
   off, it writes the file again, carrying the next version this device would write, which
   names the invite while it is open. The seed
   regenerates the invite's private
   keys, and it sits in the same encrypted file as the data key those keys unseal, so keeping
   it exposes nothing that file does not already hold.
2. **Joining** on a device, once the app has the invitation (see *Receiving an
   invitation*), starts from the version the invitation carries, or from the head when the
   device is connected and the head ranks above it. If this device holds the ward as its
   own, there is no join: its copy opens with *This device already has access to
   Tanglewood Ward*; the invite stays open.
   Otherwise: derive the invite keypair from the seed, unseal the data key with the invite's
   private key, validate as any download is validated, ask the user to confirm by the
   ward's name, then write the next version: the invite entry becomes a device entry, under
   the inviter's user for a device invite, under a new user for a user invite, with the name
   and email the joiner gives. Its `writer` is the invite's fingerprint, and it is signed by the invite's
   signing key, whose verify key the version it builds on names. The join goes out as any
   version does: with the server on, it is pushed, and joining needs a connection; with the
   server off, the app asks the new member to send an update to every member, since a device
   seals versions only to the devices the version it holds names. Until a member takes the
   join, that member's versions stay sealed
   to the open invite, and the new member reads them with the seed, which it keeps for as
   long as it holds the ward: a member who has not taken the join can send a version at any
   time. A version that names the invite and not this device is taken with the seed, and
   the join runs again on top of it, as for a join that loses below. A copy the device still holds from before it lost access is
   replaced, and nothing from that copy carries over. A join that loses to a newer version
   takes it and joins again on top of it. Where that version names neither this device nor
   the invite - the same invitation used by another device first, or withdrawn - the join is
   refused with *This invite has been used or withdrawn*.
   From then on the device signs as itself. The ward opens.
3. **Withdrawing** an unused invite is a write without its entry, by whoever made it or by
   an admin. Removing a user, and a user leaving, withdraws the invites they made.

A join and a withdrawal each drop the invite's key from the recipients, so each rotates
the data key; for a join, the joining device generates the new key, as the member it now
is. The seed lives on in the invitation wherever it was sent, and reads are open to anyone
with the document id, so without rotation an invitation found later would read every
version after it. With it, a used or withdrawn invitation opens the version it carries and
nothing later. Whoever holds the invitation file can read the ward as of that version, as
anyone holding the seed can.

The invitation is the gate. Whoever opens it first gets in, visibly, and can be removed.

## Everything else, from the document

- **Who has access**: the access list, read from the open ward. Add a device, Add a user,
  Remove, Make admin / Make member, Withdraw invite, Save invitation (open invites this
  device made), Leave, Remove device (own devices). Names and your email change in *Settings*.
- **Access notices**: the client diffs the access list between the version it last dismissed and
  the current one, one line per entry that differs: joined as member or admin, no longer
  has access, now an admin or a member, a device added or removed, an invite made or used.
  The lines name whose entry changed, never who changed it; this device's own edits are news
  like any other.
- **The ward is no longer yours**: a head whose header lacks this device, or a server that
  no longer has a ward this device had from or gave to it, whether by this device's own
  Leave or *Remove this device*, by a removal, or by the ward being deleted from another
  device. The state is the same in every case, and so is its message, *This ward is no
  longer shared with this device*; a removed device cannot read the
  versions that followed, so it names no one. The ward stops pushing for good on
  this device, its unsent changes are dropped, its copy is read-only, and the app offers to
  delete the copy, in a notice that stays until the user does. Coming back is by a new
  invitation, which joins as a first join does (see *Invites*).
- **A second device of your own**: *Add a device*, send yourself the invitation, open it there.
  The first-run screen asks for this device's name, the user's name and the user's email;
  creating a ward and joining through *Add a user* take all three from *Settings*, and a
  device joining through *Add a device* takes this device's name from *Settings* and its
  user's name and email from the ward.
- **Cleared app data, a reimaged profile or a replaced device** gives a fresh identity; wards come back by invite from
  another holder, or from your other device. The server keeps no index of who holds what, so
  there is no ward list to restore from it.

## Saving

**A command writes and pushes as it is made.** Every command in the app is a completed
action: a note is one command carrying its finished text when the user clicks OK, and so
is a contact attempt, an OK or Unable to Reach, a task change or an assignment. They arrive at the
speed a user fills in a dialog, so there is nothing to batch, and a local write is a
compress, an encrypt and a `QSaveFile` of a couple of hundred kilobytes, so each change
reaches everyone else as soon as it is made.

**Automatic updates run on any device that holds the ward.** Geocoding and ward and stake
lookup change the table of address coordinates and the ward details on their own. They
run on the device whose own action brought in the work - after an import, and after a
committed command that gives a family an address the table of address coordinates lacks,
which the command knows at construction - and on any device when a ward opens. A batch
whose push loses runs again on its device after the replay. Each run skips what is already
done and what is on the failed list, so a result lost with a push is simply computed
again.
Their results are not journalled, for the reason given above, so while the server holds a
version this app is too old to read they apply locally, drop at the replay that follows the
update, and are computed again.

**Coordinates belong to addresses, not families.** The ward holds a table from an address's
text to its coordinates, and a family's place on the map is its address's entry, so a
family whose address changes is at the new address's entry, or unmapped until it has one.
Families at one address share an entry, and an address changed back finds its entry again.
The geocoder queues each address some family has and the table lacks. A geocode result adds
the entry for its address and never replaces one already there. Coordinates a user types in
the family edit panel, against the address it shows, are their work, so they are a
journalled command on that address's entry, which involves no family. It sets the entry
whatever it holds, and its result already holds if the entry equals the typed value; its
undo puts back what the entry held when the command was built, provided the entry still
holds the typed value. A geocode landing meanwhile never conflicts with it. A family with no address has no entry to set, so the panel's coordinate fields
are disabled for it, and such a family stays off the map; this is accepted. Each automatic batch also drops the entries no family's address uses, so the
table holds only what is used; an address that comes back later is geocoded, or typed,
again.

**An automatic batch pushes once.** Each result adds its address's entry, where the document
lacks one, as it arrives, so a family leaves the unmapped list as soon as its address
resolves; it is also held by address until the batch finishes. The save and push happen
once, when the batch finishes or when a lookup completes, so an import costs one more version
rather than one per family, and a batch or lookup that changed nothing neither saves nor
pushes. When the batch finishes, every held result the document as it stands lacks is added
again, so a version that replaced the document while the batch ran loses none of them.
Addresses and unit numbers that fail to resolve go on a failed list, kept
by their text in memory for the open ward, and are not tried again until the text changes
or the app opens the ward again. A
family whose address is on it stays unmapped until someone corrects the address or types
its coordinates in the family edit panel. These triggers are the only ones;
nothing geocodes on a document change as such.

A batch requests each address once and finishes when its last request has answered. A
failed address covers every family at it, since the failed list is kept by address text.

**All writes go through `QSaveFile`**, so a crash mid-write leaves the previous file intact.

**The push follows the save.** If the save fails, memory and the in-memory journal keep
the change, nothing is pushed, and the user is told the reason. The next save that
succeeds, once the problem is fixed, writes the document and journal together with the
change in them, and pushes as usual; one write still carries both, so the local file never
disagrees with itself. Every push carries only what this device has already saved, except
a join (see *Invites*) and Leave and *Remove this device* (below), and memory runs ahead of
the file only while saves are failing and while an automatic batch's results wait for its
save. **Whatever is pending - a failed save first, then a push - is retried on the
next command, when the window regains focus, on reconnecting, on closing, and before another
ward is created or opened.** If a save still fails then, the app asks first: *Your latest
changes could not be saved and will be lost. Continue anyway?* A crash or power loss while
saves are failing loses the unsaved changes.

**Leave and *Remove this device* never touch the open document.** They are the two
commands that take this device out of the access list, and a local save seals to exactly
that list, so a file holding them would be one this device cannot open. They are offered
only while the ward is syncing (see *Every edit is a version*). Confirming one makes the
ward read-only on this device at once,
since nothing should be made after it. The command's version is built beside the open
document, through the ordinary replay, and pushed; a push that meets a newer base replays
and pushes again, as any push does. A conflict in the journal under it drops the journal,
since leaving gives up unsent changes anyway, and the command goes ahead on the server's
version.

- **When it lands**, as the head settles it (see *What the server is*), the user is told
  *You left Tanglewood Ward* or *You removed this device*, and the device keeps its file as
  it was, with the no-longer-yours flag set (see *Everything else, from the document*) and
  the journal emptied: everything in it either went out with the push or was dropped by a
  conflict under it. A Leave that deletes the ward removes the copy instead (see *Who has
  access, changed by two users*).
- **When a rule refuses it**, the user sees that rule's wording and the ward is editable
  again.

**An undo is the command's inverse, run like any other command.** A command undo can take
back is an `UndoableCommand`, which has `UndoableCommandPtr inverse() const` in place of
`undo`, never empty: for an update, the same command with
before and after swapped; for an add or a delete, the opposite command; in every case with
the heading "Undo: *original heading*" over the original's lines. Undo builds the inverse and sends it
through the commit step - its rule, `execute`, journal, save, push - and redo runs the
original again the same way. An inverse onto moved ground conflicts and is handed back like
any stale edit, so incoming versions leave the undo stack alone.

The journal and the undo stack are separate, for different reasons. The journal is an
append-only log of serialised entries for what has not reached the server, and an entry
leaves when its push lands. The undo stack owns command objects, for what this user can
take back, and an entry stays after it is pushed. An undo
moves the original from the undo stack to the redo stack and appends the inverse's
serialised form to the journal; the inverse never enters the undo or redo stack. A redo
moves the original back to the undo stack and appends its serialised form to the journal
again.

The undo stack is in memory and belongs to the session. It is cleared when the document is
closed, opened or switched, and its redo side by any new command. It holds at most 100
entries, with the oldest dropped.

- **An undo whose inverse conflicts or is refused** changes nothing, so the original stays
  on the undo stack and the user is told why, as with any command that fails. The undo of
  a removal is the one that can apply in part: it restores the removed thing and leaves
  the places that no longer stand (see *References stay whole*).
- **A command that conflicts or is refused on its first run** never enters the undo stack.
- **Access-list commands are not undoable**: each derives from `Command` and not
  `UndoableCommand`, so it has no inverse and never enters the undo stack. Undoing a
  removal would re-seal to someone just removed, and a leave or a join cannot be undone
  from inside the ward. Undo is for content.
- **`StartEmergency` and `AddTaskCategory` are not undoable either**, and derive from
  `Command` the same way: undoing a start would
  delete a response other responders may already be writing to, and an unused category does
  no harm. Undoing `EndEmergency` runs `RestoreEmergency`; the report already saved stays
  where it is.
- **An abandoned replay clears the undo stack**, whose entries then describe work that did
  not land; the to-redo file covers it.

## Where documents live

The app owns the file. Documents are stored in the local app data directory, named by
document id, and **the user never chooses or sees a path in the normal flow.** "Open" is a
list of the wards this device has access to, not a file browser. This is the largest of the
ease-of-setup simplifications.

App data, wherever this design says it, is `QStandardPaths::AppLocalDataLocation`, which
on Windows is under the user's local, non-roaming AppData. The ward files, the device keys
and the instance lock all live there, so a roaming profile never carries ward files to
another machine without the keys that open them. The ward files and the keys sit in
sibling folders, `wards` and `keys`, so the folder *Show in folder* opens holds no key.

**The list is local**, built from the wards this device holds. The server keeps no index of
who holds what, so the list is this device's own record and nothing restores it from the
server. A ward's waiting changes go out when it is next opened, and the list marks the
wards that have changes waiting.

A new document is created in app data under a fresh id, and naming it is a display concern.
**A ward's name comes from the wards it has imported**, in alphabetical order: *Tanglewood
Ward* for one, *Oak and Tanglewood Wards* for two, *Elm, Oak and Tanglewood Wards* for
three. A ward that has imported none is *Untitled ward*. The name is read from the payload, so the ward list, the window title, the invite message and the join
confirmation all use it, and a joiner sees it once the invite's key has unsealed the ward.
Its first push is `POST /documents`, made as soon as the network allows, and its journal
empties then like any other.

**Show in folder** opens the `wards` folder in app data with this ward's file selected,
where each ward is a
`.wardplanning` file in the documented format, and nothing that opens one: a user who
copies that folder to a stick for backup or support carries only files that need a key
the stick does not hold. It is there for support, and for getting the data out if the
server goes away. Backup is the local file on every member's device and the server's copy.
Besides update files and invitations, which carry a version to other devices, the app writes
no other copies apart from the developer-only export under *Debugging*, off by default:
anything it exported would be sealed to the ward's devices, each of which already holds the
ward.

## Receiving an invitation

**With the server on, an invitation is a link, and clicking it leads to joining**: the join
page, the installer it downloads, and the app, when it next starts, carry the invitation between
them (see *Invites*), so the person invited saves and opens no file of their own. The rest of
this section is the invitation file, which sharing with the server off uses.

**Opening an invitation joins.** The installer registers the `.wardinvite` and `.wardupdate` types, so
double-clicking an invitation opens Ward Planning on it. Dropping one onto the app's window
does the same, and *Open Invitation...*, prominent on the first-run screen where a new user with no
wards lands and in the ward list too, offers a file picker. The app reads the seed and the
version from the file, unseals the ward with the invite's key, and asks *Open Tanglewood
Ward on this computer?* with the ward's own name, read from the ward rather than from the file's name;
confirming runs the join (see *Invites*). Nothing is typed, pasted or
copied. An update file opens the same ways (see *Update files*).

**One instance per user.** On every desktop platform the app holds a per-user `QLockFile` in
app data while it runs, with `setStaleLockTime(0)` so that only a dead process, not age, makes the lock stale; a second
launch that cannot take the lock hands what it was opened with to the running app over a
per-user local socket, and exits. The running app opens an invitation it is handed, so
double-clicking an invitation while Ward Planning is open joins in the open window; a second
launch with nothing to hand over brings that window forward. This keeps two processes from
writing the same local file and journal.

**On phones**, an attachment opens in Ward Planning through the platform's own open-in
flow, which the phone ports use.

## Settings

*Settings* is one short form that fits a phone screen, app-wide and kept in the app's own
settings file:

- ***Use the Ward Planning server***, on by default (see *If the server goes away*).
- ***This device's name***, which the first-run screen asks for. It is the name this device
  takes when it creates or joins a ward. Changing it renames this device in every ward it
  holds that is still its own and names it otherwise: each rename is a command in its
  ward's journal, and goes out as that ward's other changes do.
- ***Your name*** and ***Your email***, which the first-run screen asks for after this
  device's name. The email may be left empty, since some members have none; the name may not.
  They are the name and email this device's user takes when creating a ward or joining
  through *Add a user*, and *Send Update* lists the email for the other members. Changing
  either sets both for the user in every ward this device holds that is still its own and has
  either otherwise: one command in each such ward's journal, which goes out as that ward's
  other changes do. **A change made on another of the user's devices reaches this one too**:
  taking a version in which this device's user has a name or email other than *Your name* or
  *Your email* sets both to the version's, and sets them for the user in this device's other
  wards in the same way.
- ***Map home***, where the map opens. The app first sets it from the device's approximate
  location; *Use current view* sets it to what the map shows.
- **Advanced**, collapsed until opened: the server address override, for testers and
  self-hosters (see *File format*). Changing it starts afresh (see *Settled*).

## Single key holder notice

While the ward has exactly one user, the app shows a **persistent, dismissible notice**,
not a per-save interruption: *Only you can open this ward. If you lose your devices, it
cannot be recovered. Add someone now.* A user with a single device also sees a gentler
suggestion to add a second one.

**While the ward has exactly one admin** and anyone else, admins see a second persistent,
dismissible notice: *You are the only admin. If you lose your devices, nobody can add or
remove users. Make someone else an admin.*

Every ward starts in these states and some will stay there, so a warning that fires on
every save would be trained away precisely where it matters most.

## The record of an emergency

**The summary report is the record of an emergency.** Ending saves it and then removes the
response from the document, so the document holds only the emergency in progress, and
nothing in it describes a past one through ids that may since name nothing. The report is a
plaintext PDF written wherever the user chooses, which is worth saying in the same breath.

## If the server goes away

The server could stop, whether abandoned, unaffordable, or deliberately retired. **Wards
keep sharing through update files** (see *Update files*), which need no server, no account,
and nothing its maintainer runs.

**The switch is *Use the Ward Planning server*, in the app's *Settings***: on by default,
and app-wide, since a server that is gone is gone for every ward. The line under it reads
*Turn this off only if the Ward Planning server has shut down. Every member of your wards
must turn it off too.* With it off, the app makes no call to the server, no ward is
syncing, *Send Update* is offered, and members send updates and invitations to each other,
under the same rules for versions, access and joining. What members lose is speed, since
changes move as fast as people send and open files; presence; the update check, which the
server serves; and Leave and *Remove this device*, which need the server.

A member who turns the server off while the others still use it reaches them only through
the update files they send: another member takes one with the server on, and that member's
next look pushes it over the server's head. The member who turned it off hears of the
others' changes only from update files, which members with the server on are not offered to
send.

The design also keeps what lets someone restore the server, each of which costs nothing to
hold on to:

1. **The document is self-sufficient.** Its access list and data key live in the
   file, so every member can open, edit and share it with no server state to restore. A
   successor needs the blobs and nothing else.
2. **The format is documented publicly** in the repository, as a specification rather than
   only an implementation: the header, sealing and wire in this design, and every payload
   field in `docs/FORMAT.md`. This is what makes "someone could adapt it" true rather than
   aspirational.
3. **Every member holds a complete, readable copy**, a `.wardplanning` file in app data that
   *Show in folder* reveals.

**A successor can restore the service with no step for members who kept the server
on.** Because
documents carry only their id and the app supplies the server address, continuity is an
operator task that members never see: at the same domain, the successor deploys the
open-source server from a current export of blobs and apps reconnect; at a new domain,
the successor also ships an app release pointing at the new address, and every existing
document follows it. Releases and the update check live on the server, so that release
reaches members automatically only if it is published while the old address still
answers; this is why the handover keeps the domain.

Members keep editing and sending updates throughout. Once the service returns, members who
turned the server off turn it back on, and sharing through it resumes: a restored head older
than a member's copy is pushed over by that member's first look (see *Every edit is a
version*).

## Failure paths

| Condition | Message |
|---|---|
| A command could not replay | Your changes could not be applied, because the ward changed first. What needs doing again is in *To redo - Tanglewood Ward - 2026-10-17 14.05.txt*, in the Ward Planning folder in Documents. With *Open*. |
| A removal among them | ... and *name* still has access until you remove them again. |
| A rule refused a replayed command | The wording the app gives for that operation, as it would if the user tried it now: *You are the only admin...*, then where the to-redo file is, as above. |
| The local save failed | Your change could not be saved: *reason*. It is kept while the app stays open and saved as soon as saving works again; closing asks first. |
| The server is unreachable | Working offline. Your changes are saved here and will go up when the connection returns. |
| A push that faults | Your changes could not be shared right now. They are saved here. |
| Head fails validation | The ward on the server could not be read. Your copy is safe and you can keep working; sharing resumes when the server has a readable copy. |
| Header format is newer | This ward was saved by a newer version of Ward Planning. Update to see the latest changes and share your work. |
| An invitation already used or withdrawn | This invite has been used or withdrawn. Ask the sender. |
| An invitation opened on a device that holds the ward as its own | This device already has access to Tanglewood Ward. |
| An invitation for a ward the server does not have | The server has no such ward. Ask the sender for a new invitation. |
| A file opened that is not an invitation | This is not a Ward Planning invitation. |
| A file opened that is not an update | This file is not a Ward Planning update. |
| An update of a ward this device does not hold | This update is for a ward this device does not have. |
| An update from a device this copy does not list, which did not join since this copy | This update is from a device that is not listed in Who Has Access. |
| An update that does not rank above the version held | You already have a newer update. |
| An invitation link opened while offline | Ward Planning could not reach its server. Connect to the internet, then click Retry. |
| An invitation link with a code that does not read | This invitation link is not complete. Ask the sender to send it again. Shown by the join page, and by the app for a code that reaches it. |
| An invitation link opened with the server turned off | This invitation needs the Ward Planning server. Turn on Use the Ward Planning server in File > Settings, then click the invitation link again. |
| An invitation link, on a device that does not hold the ward as its own, whose invite the server's version does not name | This invite has been used or withdrawn. Ask the sender. |
| A waiting invitation that the Ward Planning already running did not take | Ward Planning is already open but did not answer, so your invitation was not opened. Close Ward Planning, then open it again. |
| Leave or Remove this device while offline | Connect to the internet to leave this ward. / Connect to the internet to remove this device. |
| Add a user, Add a device or Save invitation while offline, with the server on | Connect to the internet to invite someone. |
| Any of those three while the latest change is not saved | Your latest change could not be saved, so nothing can be shared yet. |
| Any of those four with the server on, while connected but not syncing | The notice of the state that stops pushing, such as *This ward was saved by a newer version of Ward Planning...* |
| Leave or Remove this device with the server off | Leaving a ward needs the Ward Planning server, which is turned off in Settings. / Removing this device needs the Ward Planning server, which is turned off in Settings. |
| The invite's push loses to a conflict | Your invite could not be created, because the ward changed first. Try again. |
| Not an admin | In *Who has access*, a member sees *To add or remove users, ask an admin: names* in place of the *Add a user* button. |
| Head lacks this device, names no one, or the server no longer has the ward | This ward is no longer shared with this device. With an offer to delete this copy. |
| A leave lands where its user is now the only one | You are now the only user, so leaving would delete Tanglewood Ward. |

## Debugging

The document's plain JSON serves a developer-only "export decrypted
JSON" action, off by default, which warns that it writes unencrypted member data.

## Earlier versions

Ward Planning reads only its own `.wardplanning` documents and its own settings. Files and
settings from earlier releases are not migrated; an `.emergencyplan` file is treated like
any other file the app does not own. A ward starts from the directory and ministering PDFs;
teams, tags, assets, special needs and notes in a 1.0 `.emergencyplan` file are not carried
over.

Startup restores the last document from the ward list by id. A failure is reported and the
record left alone.

## Identity recovery

Device keys live only in each device's local app data. They survive an uninstall and
reinstall, because the uninstaller leaves local app data in place. Clearing local app data, a reimaged profile, or
a replaced device loses them.
**A user with another working device** invites the new one from it, and no one else is
involved. **A user who has lost every device** is removed by an admin and invited again,
which seals the data key to the new device. The single-holder and single-admin notices, and
the suggestion to add a second device, are what keep a ward out of the state where neither
is possible. Recovery is always by invitation from a device or an admin that still has
access.

## Testing

**The harness is part of the work**, since the suite starts here: one Qt Test executable linked against `WardPlanningLib`, with `tests/services`
for format, crypto, journal and replay, and `tests/server` for the fake server and the
conformance suite. The instance lock needs two processes, so `tests/lock` is a second,
small executable that starts copies of itself, each taking the lock through the app's own
lock function. `tests/spec` is a third, a reader of the format built without Qt or any of
the app's code, from `nlohmann-json`, `zlib` and `libsodium`, so that it shows the specification complete rather than the app agreeing
with itself.

- **The server's calls** are one class in the client, `Server`: create, head, fetch, push
  and open channel. It turns each into a request on a `Transport`, which carries method,
  path, headers and body out, and status and body back. The app's transport is
  `NetworkTransport`, over HTTPS and a WebSocket; the tests' is `FakeServer`, in process, so
  every client test runs `Server`'s wire encoding too. `FakeServer` holds versions in memory
  and hands over each reply and channel event only when a test asks, in either order; it can
  drop a reply after storing a write, refuse to answer, serve a chosen version (an older
  one, or another ward's under this ward's id), and answer `404` for a ward it held.
- **A test client** is a full client - its own identity, app data directory, document,
  journal and undo stack - so a multi-user test is two or three of them against one
  `FakeServer`, driven step by step with no timers. The document, journal and replay live
  in a `WardSession` class, and its sharing through the server in a `WardSync` beside it,
  neither with global state, so a test creates as many of each as it needs; the app holds
  one of each for the interface.
- **Each registered command type has a sample.** Each type registered for `fromJson` also
  registers a sample instance with a document for each outcome the type can give: one where
  its start condition holds, and, where the type has them, one where its result already
  holds and one where it conflicts. The round-trip test iterates the registry.
- **The network services and the local file store each have a fake in `WardSession`**: the
  server, the geocoder, the ward and stake lookup, and the local file store, which a test can
  make fail to save. A test sets each, so nothing reaches the network. A command reads the
  time from the system clock at construction; a test decides timestamp ordering by building
  the attempts, tasks and responses it commits with the times it chooses.

Format and crypto, in `tests/services`:

- `DocumentCrypto` round-trip
- two consecutive saves of an unchanged document produce different nonces
- the header is bound as associated data: with the unmutated file opening as the positive
  control, a header changed only where parsing and unsealing both accept it - another recipient's `sealedKey`, re-encoded validly - fails the payload's
  AEAD check, asserted as that failure; and a local file whose header id and file name are
  both changed to another ward's id fails the same way
- the known-answer vectors for the fingerprint, the former-key hash, the invite keypairs
  derived from a fixed seed, and the signed line for each of `create`, `push`, `channel` and
  `update`
- a local file holding a value in every field of every part, written by the app when the
  test runs, is read back by the reader in `tests/spec`, written only from
  `docs/FORMAT.md`, which parses every field strictly and recovers each of those values, so
  a `toJson` change that writes a field `docs/FORMAT.md` lacks fails it
- a header whose `format` is above every known version is refused whole and reported as
  newer, while one below every known version, or not an integer, fails validation as
  unreadable; for the newer case, nothing pushes while every
  edit journals and saves locally; the state clears as soon as the server again serves a
  version the app understands, and the journal then replays
- a header or payload with a missing or malformed required field is refused, never read in
  part; a payload written by the previous format version reads correctly, through its
  upgrade where the release has one
- a version whose header has a fingerprint matching no device's or invite's key pair, one
  built from one device's X25519 key and another's verify key included, or whose access
  list has a device or invite with no header entry, is refused
- a head that ranks below this copy's version changes nothing local, and the device pushes
  its next version over it, with an empty journal too, which the server keeps; one that is
  also from before this device joined, so lacks it, leaves the ward this device's, its push
  refused and retried until another member's push over it lands, after which this device's
  push is kept
- a removal rotates the key: the data key the removed user's devices held fails the AEAD
  check on the next version's payload, not only their missing recipient entry; a write
  that removes nobody keeps the key; the written header has exactly the expected entries,
  each matching an access-list key
- a device the server mentions but this client did not admit is never sealed to
- a version under a key this device never held for the ward, naming none of its keys
  among its former keys, is refused and changes nothing
- a version of another ward this device holds, served under this ward's id, is refused as
  not descending and changes nothing; the same version with its header's id rewritten to
  this ward's fails to decrypt and changes nothing
- after a join, and after a withdrawal, the data key the invite's seed unsealed from the
  version naming it fails the AEAD check on the next version's payload
- an invitation file written by *Add a user* reads back to the same document id and seed,
  and any other file, a `.wardplanning` among them, is refused as not an invitation

The journal and replay, in `tests/services`:

- every registered command type's sample round-trips through the journal, judged by
  behaviour: on each of the sample's documents, the original and the rebuilt command give
  the outcome that document was registered for and leave equal documents, the document
  unchanged where the result already holds or the command conflicts; both give equal
  descriptions; and the journal survives closing the app
- an emergency response mutation and an access-list change each enter the journal, replay,
  and reach the server by the same path a directory edit does
- an automatic geocode result applies and pushes, and when that push loses it is absent
  from the replayed document, the journal is untouched by it, and the geocode then runs
  again and the coordinates come back
- a family edit opened, then a remote version changing that family applied, then the edit
  confirmed: the edit conflicts, the remote change is still there, and the journal is empty
- a geocode lands between an offline edit to a family's phone and its replay: the edit
  applies, and the family has both the new phone and its address's new entry
- an address edit places the family at the new address's entry on every device that takes
  it, unmapped until the geocode for it lands, on the editing device as well; a geocode
  for the old address that lands before the edit, or after it, leaves the family at the new
  address's entry and none other
- typed coordinates set the entry for the address, are not replaced by a later geocode of
  that address, and are restored to the previous entry by their undo; typed offline and
  replayed after a geocode of the same address, they apply and the journal is not abandoned
- an automatic batch drops the entry of an address no family has any more, and keeps every
  entry in use
- geocoding the families of an import pushes one version for the whole batch, and an
  address that fails to resolve is not tried again while the ward stays open - on later
  versions, or by a command that gives another family a new address - until its text
  changes
- each geocode result maps its family as it arrives, before the batch finishes; a version
  that replaces the document while the batch runs ends with every held result applied
- a batch with two families at one address sends one request for it, maps both families
  by their shared entry, finishes, and pushes once
- a command that changes no address starts no geocoding; two connected clients that each
  take a version with nothing to geocode leave the server's version where it was; a device
  that takes another device's import runs no batch for its addresses
- two offline edits to different members of one family both apply
- an offline removal of a member, replayed after someone changed that member's phone,
  conflicts and leaves the member with the new phone; the same removal replayed onto an
  unchanged member applies, and its undo restores a member equal to the one removed
- an offline task deletion, replayed after another responder resolved that task, conflicts
  and leaves the task resolved with its notes; an offline team deletion, replayed after
  someone added a member to that team, conflicts and leaves the team
- a special-need note edit and a phone edit to the same person, offline on two devices,
  both apply
- two users offline each add a different member to the same team, and both members are
  on the team afterwards
- an offline removal of a team member, replayed after someone made that member leader,
  conflicts and leaves them member and leader; removing the leader clears the leader with
  them, and its undo restores both
- an undo after a remote edit to a different family applies and reaches the server as its
  own version; an undo after a remote edit to the same field conflicts and leaves the
  remote value
- a journal whose commands all find what they expect applies in full and pushes, and the
  pushed document holds every one of their effects
- one conflict in a journal of several leaves the server's version exactly as it stood,
  including the changes that would have fitted, and the to-redo text holds the journal's
  descriptions with the journal empty
- a command whose target someone else deleted is a conflict
- the to-redo text equals its exact expected text - what stopped the replay, each heading
  and its lines, values included, and the mark on the one that clashed - after the family
  it names is renamed, and a later abandonment's text holds only its own journal
- after an abandoned replay, a new command pushes successfully
- every item of the device-local state round-trips through the local file, and a pushed
  version's payload carries none of it; a version from the server carrying `device` is
  refused and changes nothing
- the only user's Leave asks before deleting, pushes a version naming no recipient that
  withdraws any open invites, and removes this device's copy; the pushed body is exactly a
  header with `recipients` empty and its `\n`, and afterwards a `PUT` from any former
  device and a `POST` of that id are each refused; the user's second device enters the
  no-longer-yours state, its journal dropped and its copy read-only until deleted; an
  invitee's later join is refused as withdrawn; with the answer to that final push dropped,
  the next head, naming no one, removes this device's copy without asking again
- the only user's Leave, made while an invite is open and replayed after that invite's join
  landed: with the newcomer a member, it is refused with the last-admin wording and the
  ward keeps both users; with the newcomer an admin, it applies, the ward stays with the
  newcomer, and nothing is deleted
- with the server on, Add a user and Add a device are offered only while the ward is syncing - not offline, and
  not while connected with a newer format on the server, where the newer-version notice is
  shown instead - and an invitation is saved only
  after the version naming it is on the server; an invite whose push loses saves none
- an invite whose push is stored but whose reply is dropped, with the app closed before the
  next fetch, offers *Save invitation* after that fetch, and the invitation joins; once the invite is
  used, withdrawn, or abandoned in a replay, the seed is gone from the local file and no
  invitation is offered; *Add a user* with no answer to who it is for makes no invite
- Leave and Remove this device are offered only while the ward is syncing, and with the server off show its notice; once confirmed, the ward accepts
  no edit; on a push refused by a rule, the ward is editable again and the local file is
  unchanged; on a push that succeeds, the user is told they left, and the local file still
  opens on this device, read-only, no longer this device's, with an empty journal; with the answer dropped, the next head ends in
  that same state; with the app closed before an answer and the push stored, the next
  start finds the ward no longer this device's, and with the push not stored, finds it still a member; a
  Leave whose push meets a newer version on which an earlier journal entry conflicts drops
  the journal and lands
- a save that fails leaves the local file as it was and nothing pushed, with the change
  still in memory; once saving works again, regaining focus saves and pushes it with no
  further command; closing while saves still fail asks before discarding it
- two responders working offline: every attempt from both sides lands, asserted by exact
  attempt counts per family and each attempt's notes
- two responders offline each add the first attempt on a family: both land, and the family
  shows both
- two responders offline mark the same family OK and Unable to Reach: both attempts land,
  neither journal is abandoned, and the family's status is the outcome with the later
  timestamp, whichever responder reconnects first; the two reconnect orders leave equal
  documents, with the attempts newest first
- two responders who each start an emergency offline end up in one emergency holding both
  responders' attempts, and neither journal is abandoned
- ending a response saves a report holding every one of its attempts and tasks, then removes
  the response; a responder offline adds attempts in it and reconnects after the end:
  their journal is abandoned, and the to-redo text holds each of those attempts
- an end replayed onto a version where another responder added an attempt to that response
  conflicts, and the response is still there with that attempt
- undoing an end puts the response back equal to what was removed, and the report file is
  left in place
- an end whose report cannot be written leaves the response in progress and adds nothing
  to the journal
- an attempt on a family replays onto a version where an import removed that family, lands,
  and the report names that family as the attempt recorded it
- an import replayed onto a version where someone else added a family applies, and that
  family is still there afterwards, asserted by its id; an import replayed onto a version
  where someone else edited a family the import changes is a conflict
- undoing a directory import that removed a family restores its people's team, asset and
  ministering memberships
- re-importing the same directory keeps every note, every special-need note and every
  family on the map, and holds no change for families the PDF leaves as they were
- a ministering import from a PDF older than the directory, naming one family and one member
  of a matched family that the directory does not list, applies on its first run, adds
  neither, and leaves no group or district holding an id the document lacks
- a ministering import replayed after a member removal's cleanup changed a group conflicts,
  and the group keeps the cleanup's result
- deleting a family in a ministering group's families, whose people are in teams, assets,
  ministering and task assignments, removes the
  family and its people from every one of them, and undoing the delete restores each;
  removing one member through the edit panel does the same for that person
- deleting a team unassigns the open tasks assigned to it, and undoing the delete assigns
  them again
- removing a person who holds an open task and a resolved one unassigns the open task and
  leaves the resolved one assigned to them; the task list and the report name them as the
  assignment recorded them, and an attempt they made names them the same way; reopening the
  resolved task then reopens it unassigned, and a reopen made before the removal, replayed
  after it, conflicts and leaves the task resolved and assigned to them
- an offline addition of a person to a team, and an offline task assignment to a person,
  each replayed after that person was removed, conflict; an offline removal of a person,
  replayed after someone added them to another team, takes them off that team too, and one
  replayed after someone assigned them a task unassigns it; in each, no team or task is
  left holding a missing id
- deleting a family whose people are on two teams, then deleting one of those teams and
  undoing the family's delete, restores the family and its people's place on the other
  team; an undo after someone else changed each kind of place the removal held (an asset
  deleted, a group replaced, a presidency role or a task given to someone else, a task
  deleted) restores the family and leaves each of those places with the other user's value
- two users delete the same family; one undoes, someone removes a member from the family,
  then the other undoes: the removed member is put back in no team, asset, group or task
- a local save that removed someone still accepts the pre-removal version from the
  server, and the journal replays onto it: the save did not rotate, so the one key this
  device trusts is the one the server's version is under
- a push that carries an access change rotates, and the version after it names the old
  key among its former keys; a device offline across two rotating pushes by others
  accepts the latest version, which names both keys it missed
- a push that removes someone is stored, its reply is dropped and the app restarts: the
  next fetch takes the version by its former keys, trims the journal by the mark, and
  applies nothing twice
- running a command does not change the command: one command object, executed where it
  applies, serialises to the same entry it gave before it ran, and the same object executed
  next on a moved version conflicts and leaves that version untouched, which fails if
  `execute` captured anything
- setting your name and email, and renaming one of your devices, each reach every device by
  the ordinary path, and changing another user's or renaming their device is refused
- an access-list command replays: two admins removing different users both apply; removing the
  same user twice applies in full; two role changes to one user both apply, and the later
  one stands; a
  removal replayed after that user added a device applies and takes the new device too; one
  replayed after that user made an invite withdraws it, and that invite's seed cannot
  unseal the version the removal wrote; a user who leaves has their open invites withdrawn
- the last-admin rule, and the rule that a leave made while others remained cannot land
  where its user is now the only one, refuse the command that would break them, both when
  the user tries it and when it replays onto a version where the rule has come to apply:
  the ward is left with an admin, two users leaving at once leave one of them in it, and
  the message is the rule's rather than a conflict's;
  removing a user's last device is refused with *To stop using this ward, use Leave*
- a removal made offline by an admin who is demoted before it replays is refused with the
  member's wording, and the user it named is still there

Update files, in `tests/services`, with no server:

- two devices that each send version 5 converge: the one with the lower fingerprint takes
  the other's 5, replays its own changes and sends 6; the other sets the lower 5 aside and
  takes 6, and both then hold equal wards, each change present
- *You have changes to share* through that exchange: shown on both after their edits,
  cleared on both by sending 5, shown again on the lower-fingerprint device after it takes
  the other's 5 and replays, cleared by sending 6, and not shown again on the other device,
  whose journal still holds its entries after it sets the lower 5 aside
- an update file that does not rank above the version held is set aside and changes
  nothing; one whose signature does not verify is refused, and so is one whose writer the
  held access list does not name, unless that writer joined since this copy
- an update from a member who joined since this copy is taken by a device that never saw the
  invite: the member's first update, written by the invite, and a later one, written by the
  member's device, whose signature is checked against the update's own access list
- after a removal reaches a device, an update file written by the removed device is
  refused, and the removed device cannot open the next version
- a user invited and joined entirely through files: the invitation carries the version, the
  join opens the ward, the join's update taken by another member lets that member's next
  version be read by the new member; and a member's version written before taking the join
  is read by the new member with the seed
- after the new member has taken a version that names it, a version from a member who never
  took the join, ranking above, is taken with the seed, the join runs again on top, and the
  new member still holds the ward; once that member takes the join, all hold equal wards
- update files that cross a rotation converge: an admin removes a user and sends, a member
  who has not taken that sends a version under the old key ranking above it, and the admin
  takes it, its removal replays on top and rotates again, and the member takes the next
  version; the removed user's devices open neither of the admin's versions, nor any the
  member writes after taking one
- the same invitation used on two devices: both join, and the two joins tie in rank; a
  member takes the first that reaches it and refuses the second, whose writer, the invite,
  it no longer lists; the second device learns *This invite has been used or withdrawn* when
  it takes the member's next version, and the first device takes that version

Names and email in *Settings*, with no server:

- changing *This device's name*, or *Your name* and *Your email*, journals one command in
  each ward this device holds that has it otherwise, and none in a ward that already has the
  new value or is no longer this device's
- a second device of the same user, taking a version with the new user name and email, sets
  *Your name* and *Your email* to them and journals one command in each of its other wards
  that has either otherwise; a ward held only by the second device ends with the new name
  and email
- *Send Update*'s dialog, with this device's user between three others, two with an email
  and one without, lists the three others and no one else, and *Copy Emails* copies exactly
  the two emails, comma-separated; when this device's user has two other devices, its
  reminder names exactly those two, and with no other device it has none

The server switch, against the fake server:

- with the server off, the fake server records no call while a ward is opened, edited,
  sent as an update and joined through an invitation; *Send Update* is offered, and Add a
  user saves the invitation at once; with the server on, *Send Update* is not offered
- with the server on, an update file that ranks above the server's head is taken, and the
  next look pushes the next version over the head, which the server keeps; one that ranks
  below the head is taken, and the next look takes the head and replays onto it
- members who traded update files with the server off turn it on: the first to look pushes
  over the older head; each other member takes the version now there, or, holding one that
  ranks above it, pushes over it in turn; and all end holding equal wards

Against the fake server, in `tests/server`:

- a push numbered one above the stored version is kept; one at or below the stored number,
  including a second push of the same number from another device, is refused, and that
  device's journal replays on the fetched version and pushes the next number
- a write whose signature is not from a device the current header names, or whose signer is
  not the header's `writer`, is refused
- the server stores a write only when its number is above the stored one, its header is well
  formed and names its document, and its signer is named as the design requires, and
  refuses it otherwise, with the `Ward-` headers the header table lists on every answer
- a refused push followed by a head without this device puts it in the no-longer-yours
  state; a refused push followed by an unchanged head leaves the journal as it was, tells
  the user once that changes could not be shared, and is retried; a refused join reports
  the invite as used or withdrawn only when the head names neither this device nor the
  invite, and opens the ward when the head names this device
- a `PUT` to a document id the server does not hold is refused, and every other document
  keeps its version and contents
- a `POST` whose answer is lost is settled by the next look, which finds the document and
  empties the journal by its landed mark; no second `POST` is sent
- a downloaded version that fails validation replaces nothing
- a ward this device has had on the server, now answered `404`, is treated as a removal:
  its journal is dropped, its copy is read-only and offered for deletion, and no `POST` is
  ever sent for it
- edits made while unreachable are kept in the journal and replay on reconnect
- a device whose local file could not be read takes the current version, makes a new
  edit, and that edit reaches the server, numbered above its mark in that version
- a device whose local file cannot be read, still named by the head, opens the ward with
  the current version and an empty journal
- a push the server stores but whose reply never arrives: on the next fetch the entries it
  carried leave the journal by the device's mark, without a replay or a conflict, and
  nothing is applied twice, asserted by exact counts of the added elements (contact
  attempts, tasks, responses) and an unchanged access list; repeated with a journal that
  sets one field twice, with the app closed before the next sync, and with another device
  pushing on top of the landed version, changing one of the same fields, before this device
  hears of it
- a command made while a push is in flight stays in the journal when that push succeeds,
  and goes out with the next push
- a server ahead with an empty journal fast-forwards without a prompt
- a device whose head lacks it stops pushing, drops its journal, makes its copy read-only
  and says the ward is no longer shared with it, both mid-session and on next open, keeping the copy
  until the user deletes it; a removed user invited again joins from the device holding
  the old copy, which is replaced by the joined version with nothing from the old copy or
  journal in it
- a user joins only through an invite the current header names, and a used or withdrawn
  invite is refused
- an invitation opened by a device the ward already names joins nothing: the ward opens,
  the header is unchanged, and the invite is still open for its recipient
- a join whose answer is lost - retried in the same session, or with the invitation opened
  again after a restart - opens the ward as a member and never reports the invite as used
  or withdrawn; on a re-invited device still holding its old read-only copy, that copy is
  replaced by the current version
- an operation whose answer is lost, with the server then unreachable, leaves the device
  in the state its table row gives for as long as the server stays away, and the first
  look once it returns settles it; a Leave unknown at close, with the server unreachable
  at the next start, reopens editable, and the next look that finds the removal drops what
  was edited meanwhile
- two admins removing each other: the first stands and the second's write is refused
- the channel refuses an open not signed by a device the current header names, and accepts a
  key holder's
- the channel reports who is present, reports a newcomer to those already there, and reports
  a departure on close; removing a user closes their devices' channels
- a version notice on the channel causes the other clients to fetch and validate

The instance lock, in `tests/lock`:

- while one process holds the lock, a second is refused it; once the holder is killed, a
  new process takes it; a second process started with an invitation's path hands that path
  to the holder, which receives it, and exits

The fake and the real server are checked against each other. One conformance suite, written
against the client's server interface, runs against both: against the fake in the ordinary
test run, and against the real server over HTTP when `WARD_PLANNING_SERVER_URL` is set. A
disagreement is resolved in whichever implementation is wrong, never by loosening a test.

## Hosting notes

Where the server runs, and findings to seed its own design. Figures marked *verified* were
checked against Cloudflare's documentation on 2026-09-13; the rest are recalled or estimated
and need confirming.

**The server runs on Cloudflare Workers, with one SQLite-backed Durable Object per ward**,
and its code lives in `server/` in this repository. A Durable Object is a single-threaded
unit with its own storage, which maps directly onto what this design asks: atomic version
checks, the blob, and the live channels for one ward held in one place, so broadcasting a
version notice to everyone present is a local operation. Durable Objects accept WebSockets
and can hibernate them, which is what makes a held-open channel per reader affordable.
Patching, TLS, uptime, DDoS protection and point-in-time recovery (believed 30 days,
recalled) belong to the platform, which suits a server operated by one volunteer. It also
runs away from any local disaster the ward is responding to. Members reach it over the
public internet with no extra client.

**The wire is what makes the server portable.** The interface above and the conformance
suite define it, so moving to another host is a rewrite of a small server against the same
suite.

**Development runs the server locally** under `wrangler dev`, where test runs leave no
documents behind and spend no quota, and the conformance suite reaches it through
`WARD_PLANNING_SERVER_URL`. A development Worker at its `workers.dev` address is deployed
alongside; the production Worker serves the domain.

**Capacity needs working out for a held-open channel.** Free-plan limits (*verified*):
100,000 Worker requests and 100,000 Durable Object requests per day, reset at midnight UTC;
100,000 SQLite rows written and 5 million read per day; 5 GB storage total, 1 GB per object;
2 MB maximum row or BLOB size. What is not yet estimated is how a hibernatable WebSocket per
open ward bills against those limits, and what a version per command costs for a ward in
ordinary use. Both
numbers decide how many wards the free plan holds, so they belong in the server's own design
rather than guessed at here.

**Storage is ample.** A real ward's 1.0 file, 280 KB of JSON, compresses to 45 KB with
zlib, so each ward's payload fits in one row well inside the 2 MB limit, and 5 GB holds
over 100,000 such documents. Every document reaches the server, throwaways included, and
the store grows with documents rather than with edits. Pruning is an operator action and
not part of this interface.

**Running unattended** needs billing on the free tier or on a payment method that outlives
the operator, the domain registered for the maximum term with auto-renew, and no secrets
that need hand rotation.

**Trust model: hostname plus TLS.** Whoever controls the domain is the server, which is
exactly what lets a successor take over at the same address. Clients decrypt every blob
themselves and seal only to keys an earlier version already admitted, so whoever holds the
domain sees ciphertext and fingerprints only.

**Handing over** needs a second Super Administrator on the Cloudflare account, credentials
(registrar, Cloudflare, GitHub) and the platform code-signing credential in a password
manager with
emergency access, a second owner
on the GitHub repository, a runbook, `server/README.md`, covering deploy, data location,
restore and migrating to another host or domain, and a scheduled export of all ciphertext
blobs to a second provider the successor controls. The export is ciphertext and fingerprints
only, which is a smaller thing to hold carefully than a members list would be.

**Surviving with no successor**: every member already holds a complete, editable local copy
and keeps working; sharing is what pauses.

## Open points

- **Free-plan capacity** under a held-open channel is not estimated.
- **Creating documents is open.** A per-address limit on `POST /documents` is the first
  answer; a shared secret in the app is the second.
- **Access-list size in the payload** is a few hundred bytes per user and does not matter.
- **Pruning unused documents.** Every document reaches the server, so throwaways
  accumulate. The head already carries the current version's publish time; adding a
  last-read time per document, touched when a head is read, would let an operator rule
  prune a document nobody has opened or written in a year. Pruning a ward still in use
  removes its members from it (see *Settled*), which such a rule has to weigh against the
  storage it frees.
- **Recovery from a member's local file.** Recovery is a new ward rebuilt from the PDFs. A
  member's own local file could be published as the new ward instead, keeping notes,
  ministering and emergency data the PDFs lack: one "Publish as a new ward" action, which
  creates a document under a fresh id with no former keys or landed marks, and removes users
  from its access list as it goes, so the device that caused the trouble is not carried
  over.
