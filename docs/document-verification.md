# How to check that a driver's documents are genuine

**Be honest about what software can do.** A photo of a good fake looks the same as a photo of an original.
The app therefore does two things: it catches paperwork that does not add up, and it forces a person to
confirm each document in a way that cannot be faked from a phone. Approval is blocked until both are done.

## What the app already does by itself
- Documents can only be taken with the live camera. No gallery uploads, PDFs or screenshots.
- The same photo cannot be used twice, for another document or by another driver.
- One National ID, one licence number and one plate per account.
- Live face check (turn right, left, up, down) compared by a person with the ID photo.
- A built-in video call (admin panel, driver review, "Start video call"): the reviewer rings the driver inside Aarohan Captain, asks to see each original, and saves still photos of the live video against the application.
- Licence, registration, insurance and fitness dates must still be valid when the driver applies.

## Added now (admin panel, driver review, "Are the documents genuine?")
Automatic checks, shown in green / amber / red:
- Account name and the legal name on the ID look alike. Age is 18 or over. Nothing is expired or about to expire.
- The plate, ID, licence or name plus date of birth is not already on another driver (red, blocks approval).
- The insurance policy number, payout number or next-of-kin phone is not shared with another driver (amber: check who owns it).

Then the reviewer records **how** each of the five documents was verified. All five are required before the
Approve button works:

| Method | When to use it |
|---|---|
| Original shown live on a video call | The driver holds each original to the camera on a WhatsApp or Meet video call. Ask them to tilt it for the light, show both sides and the plate on the vehicle. Note the date and time. Works fully online. |
| Original document seen in person | The driver came to an Aarohan office or meeting point with the originals. Best method. |
| Confirmed with the issuer | You phoned or visited the issuer and they confirmed the number and name. Write who you spoke to and any reference. |
| Checked in an official system | A government or insurer system you were given access to. |

## What to do for each document
1. **National ID**: look at the original, compare the face with the person in front of you and with the live face check.
2. **Driving licence**: original seen, or ask DRTSS (Chilambula Road, Lilongwe, +265 1 756 138) to confirm the number and class.
3. **Vehicle registration book**: original seen. The plate, make and colour must match the vehicle. Look at the vehicle itself.
4. **Insurance certificate**: phone the insurer's office with the policy number and ask them to confirm the name, plate and dates. Note the person and reference.
5. **Certificate of fitness**: original seen with the sticker or number, or confirmed with the testing station that issued it.

## Practical rule for the pilot (online)
Do a short video call with every new captain before the first trip: originals to the camera, then the vehicle and plate. Confirm the insurance by phoning the insurer. A call is weaker than holding the paper, so for a first few captains an in-person check is still best if one is convenient. For a large number later, ask DRTSS and
one or two insurers for a formal arrangement to confirm documents quickly.

## Re-checking
When any document expires or is replaced, the driver goes back through review. A new submission clears the earlier
verification records so changed documents are checked again.

## Switching it off (testing only)
`REQUIRE_SOURCE_VERIFICATION=false` removes the second gate. Never do this in production.

## Not claimed
I did not find a public online service that checks Malawi licences, fitness certificates or insurance certificates, so none is used. If
DRTSS or an insurer offers one, it can be added as another "Checked in an official system" source.

## Video call from the admin panel
1. Open the driver in Drivers, Pending, Review. Press **Start video call** under "Are the documents genuine?".
2. The driver's phone rings inside Aarohan Captain (they must have the app open and signed in). If there is no answer after a minute, phone them and ask them to open the app.
3. Ask for each original in turn, then the vehicle and number plate. Press **Take photo** on every clear frame. Photos are saved with the application (up to 20 per call) and shown in the review window.
4. Then set "How each document was verified" to "Original shown live on a video call" and write the date and time.

Limits to know:
- The captain app needs the camera and microphone. The microphone permission is new, so the captains' app (APK) must be rebuilt for audio. Without audio, video still works and you can talk on the phone.
- Free STUN servers connect many but not all mobile networks. If calls fail, add a relay (TURN) server in the `WEBRTC_ICE_JSON` setting.
- A call lives in server memory, so a restart ends it.
- Only a driver whose application is submitted and waiting can be called.
