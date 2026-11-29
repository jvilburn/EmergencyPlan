#include "InvitationLinkTest.h"

#include "Base64Url.h"
#include "Crypto.h"
#include "InvitationLink.h"
#include "SendLinkDialog.h"

#include <QClipboard>
#include <QGuiApplication>
#include <QMimeData>
#include <QPushButton>
#include <QTest>

InvitationLinkTest::InvitationLinkTest(QObject* parent)
    : QObject(parent)
{
}

void InvitationLinkTest::codeRoundTripsAndTheLinkCarriesItAfterTheHash()
{
    DocumentId document = DocumentId::generate();
    QByteArray seed = Crypto::randomBytes(Crypto::KeyBytes);

    QString code = InvitationLink::code(document, seed);

    QCOMPARE(code.size(), qsizetype(66));
    QCOMPARE(code, document.toString() + "." + Base64Url::encode(seed));
    std::optional<InvitationCode> parsed = InvitationLink::parse(code);
    QVERIFY(parsed.has_value());
    QVERIFY(parsed->document == document);
    QCOMPARE(parsed->seed, seed);
    QCOMPARE(InvitationLink::link("https://example.test", code, "Tanglewood Ward"),
             "https://example.test/open#" + code + ".Tanglewood%20Ward");
    QCOMPARE(InvitationLink::link("https://example.test", code, "St. George (YSA) #2"),
             "https://example.test/open#" + code + ".St.%20George%20%28YSA%29%20%232");
}

void InvitationLinkTest::parseRefusesWhatIsNotACode()
{
    QString code = InvitationLink::code(DocumentId::generate(), Crypto::randomBytes(Crypto::KeyBytes));
    QVERIFY(InvitationLink::parse(code).has_value());

    QVERIFY(!InvitationLink::parse(QString()).has_value());
    QVERIFY(!InvitationLink::parse(code.left(65)).has_value());
    QVERIFY(!InvitationLink::parse(code + "A").has_value());
    QVERIFY(!InvitationLink::parse(QString(code).replace('.', '_')).has_value());
    QVERIFY(!InvitationLink::parse(code + "." + code).has_value());
    QVERIFY(!InvitationLink::parse(QString(code).replace(30, 1, "!")).has_value());
    QVERIFY(!InvitationLink::parse("https://example.test/open#" + code).has_value());
}

void InvitationLinkTest::messagesSpeakToTheRightPerson()
{
    QCOMPARE(SendLinkDialog::userInstructions("Paula"),
             QString("Your invitation for Paula is ready. Send Paula this message, by email or text:"));
    QCOMPARE(SendLinkDialog::userMessage("John", "Tanglewood Ward", "https://example.test/open#abc"),
             QString("John is sharing Tanglewood Ward with you in Ward Planning. Click to open it:\n"
                     "https://example.test/open#abc"));
    QCOMPARE(SendLinkDialog::deviceInstructions(),
             QString("Your invitation is ready. Open this link on your other device:"));
}

void InvitationLinkTest::theButtonCopiesTheMessageAlone()
{
    SendLinkDialog dialog(SendLinkDialog::deviceInstructions(), "https://example.test/open#abc",
                          "https://example.test/open#abc", "Copy Link", nullptr);
    QGuiApplication::clipboard()->setText("something else");

    QPushButton* copy = nullptr;
    const QList<QPushButton*> buttons = dialog.findChildren<QPushButton*>();
    for (QPushButton* button : buttons)
    {
        if (button->text() == "Copy Link")
        {
            copy = button;
        }
    }
    QVERIFY(copy != nullptr);
    copy->click();

    QCOMPARE(QGuiApplication::clipboard()->text(), QString("https://example.test/open#abc"));
}

void InvitationLinkTest::theMessageIsCopiedWithItsLinkAsALink()
{
    QString link = "https://example.test/open#abc.Smith%20%26%20Jones%20Ward";
    QString message = SendLinkDialog::userMessage("John", "Smith & Jones <2nd> Ward", link);

    // The words are kept as words, and the link, whole, is the one link.
    QCOMPARE(SendLinkDialog::richText(message, link),
             QString("John is sharing Smith &amp; Jones &lt;2nd&gt; Ward with you in Ward Planning. Click to open "
                     "it:<br><a href=\"https://example.test/open#abc.Smith%20%26%20Jones%20Ward\">"
                     "https://example.test/open#abc.Smith%20%26%20Jones%20Ward</a>"));
    QCOMPARE(SendLinkDialog::richText(link, link), QString("<a href=\"%1\">%1</a>").arg(link));

    SendLinkDialog dialog(SendLinkDialog::userInstructions("Paula"), message, link, "Copy Message", nullptr);
    QGuiApplication::clipboard()->setText("something else");
    QPushButton* copy = nullptr;
    const QList<QPushButton*> buttons = dialog.findChildren<QPushButton*>();
    for (QPushButton* button : buttons)
    {
        if (button->text() == "Copy Message")
        {
            copy = button;
        }
    }
    QVERIFY(copy != nullptr);
    copy->click();

    // Both forms are on the clipboard: the words for a text message, the link for an email.
    const QMimeData* copied = QGuiApplication::clipboard()->mimeData();
    QCOMPARE(copied->text(), message);
    QVERIFY(copied->hasHtml());
    QVERIFY(copied->html().contains(QString("<a href=\"%1\">%1</a>").arg(link)));
}
