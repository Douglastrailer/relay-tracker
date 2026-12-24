// ============================================================
// Relay v2.47 of 18 December, for the shops in RELAY_OLD_SHOPS (look.js). Built by tools/build-old-version.py into old.html and old-*.
// Only security fixes and broken things go in here. Nobody signs in on this page: without a sign-in it goes back to the normal site.
// ============================================================
function oldLeave(){   // back to the normal site (sign-in, landing page)
  try { localStorage.removeItem('relay.old'); } catch(_){}
  location.replace('/' + location.search + location.hash);
}
async function oldStop(profile){   // true = this person does not belong on the old version
  if(profile && RELAY_OLD_SHOPS.includes(profile.org_id) && ['shop', 'mechanic'].includes(profile.role)) return false;
  oldLeave(); return true;
}
