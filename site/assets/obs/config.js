// sg-obs config for elbow.health.sovereignweb.site, from SovereignWebsite/Site__Template__Observability 89fc3ae
// sites/elbow.health.sovereignweb.site/site.json (cl-1.observability@dinis, 16 Dec 2026), with enabled true and its about
// key dropped. The lane tokens and the key are public on purpose: a token can only append to its lane, the key can only
// encrypt. Loaded before assets/obs/sg-obs.js (v1.4.1, byte for byte). visitor true, visitor_days 30: a random visitor
// code, replaced after 30 days, deleted under DNT/GPC and by Pause. Basis: Dinis, 16 Dec 2026, yes to sg-obs for each
// health site when its keeper asks (relayed by cl-1.health.conductor and cl-1.observability).
window.SG_OBS_CONFIG = {
 "enabled": true,
 "site": "elbow.health.sovereignweb.site",
 "hosts": [
  "elbow.health.sovereignweb.site"
 ],
 "endpoint": "https://dev.send.sgraph.ai",
 "vault_id": "ipg03cri",
 "lanes": [
  "3a4a1cd0f0b4973d1a09d579014076b28fe08f7ce333f675a539a1281c2422c8",
  "e90c6e889f223e9c7a474ee482583d27fb17f0b63c6720756c599e52e6857b8f",
  "d4a06eb4a8a878a1753eeb85d568064f9d6f4ce6a373b4eddc6c4c2a8b995d8a",
  "b2a3af6446862cd6ce4e388f5f36f429b6996a9e9a0678a36263f90c795b4ae7",
  "e91064c7c88cfd5b0205fd16f676a7be761f824e5da7fac3e7c0cfc90f93be25",
  "b0a1a3dd3241116ea5f08edaeaf2645532c3321ae5fb85063d343bd67b290c68",
  "59074fa11f25bdb17883d51fba2c932457fa0c974914d2299231e49d0ef0bd4f",
  "7f7a6a16b65e9c5a9e65a113637ebce9a7ded30ef6ee2a5ec7bab135e32b3050"
 ],
 "recipient": {
  "fingerprint": "sha256:059d09cc1bcacda8",
  "encrypt": "-----BEGIN PUBLIC KEY-----\nMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAzaz9/aq5WbGgEJ1DNkcf\nTztPROH0xNP4ERGFJ1uFRQLDKKkId/i12KEOS4hN1Zt+Sq6esUNjprmEZDFhfx4y\nefU6wtWaSHScXNWji3M5Zus1SRz0olnHAdNSDcsN9LLrxp/JX/koB9QIC2fhKFH2\nLtMzjWZ4kVqkQAcGM7ZTrO4OdTW94TmhGneBRm4ye2L4QEnGGDbeoLvILPG2JiYZ\n8d582qM/e4Sq2AK7516ZU1w8gJNny2Nz7lDrc0KwNkf76uvwsDeTxDQZK18shQwK\nzLWCaPjtDGZzk8z4JNJWI8STdoX5O1KTOC9E4bROWnB04jT+ONbXgM7y6TuSOoxY\n3Nauldi/pi7N0Ev2gWCyjHzQDUHukGFDCDVepHCx/57f9VLByPsifzBoWLSD+iUS\nOlJ7UqJ71hE7npVBXdX8jbXJyOp4rbf4/on3Y5Lkh/uJiDAoCNYhGI/baWr6BaGc\n8RkP00oFR3GhZsPVykzm11yasv+ReqDq+FdPHCUb75WqLnX8DMQSciB/LoSgZHjG\nzokxtXfsdRZfaL0IyyQ5x25FU+dmgirgkQj2YIMKqTQjAXt6HSQEJfGFhe11tVYj\nhFCzXX8Wb+JQM6SV0tNq4zdAv8oQ+IT16jW4EEAcZlMnGO8+GoCdtP5mJ9dG4rUS\nHFGYJvC74pR/kmIW2xSLsF0CAwEAAQ==\n-----END PUBLIC KEY-----\n"
 },
 "cap": 4,
 "pause_key": "sg.obs.off",
 "about_url": "/policy/#counting",
 "privacy_url": "/policy/",
 "event_cap": 20,
 "country": true,
 "visitor": true,
 "visitor_days": 30
};
