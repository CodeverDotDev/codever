const fs = require('fs');
const path = require('path');
const termsVersion = require('./terms-version');

const uiTermsVersionFile = path.resolve(
  __dirname,
  '../../../codever-ui/src/app/core/legal/terms-version.ts'
);

describe('Terms of Service version', () => {
  it('is the same in codever-api and codever-ui', () => {
    const ui = fs.readFileSync(uiTermsVersionFile, 'utf8');
    const uiVersion = ui.match(/version:\s*'([^']+)'/);
    const uiEffectiveDate = ui.match(/effectiveDate:\s*'([^']+)'/);

    expect(uiVersion && uiVersion[1]).toBe(termsVersion.version);
    expect(uiEffectiveDate && uiEffectiveDate[1]).toBe(termsVersion.effectiveDate);
  });

  it('has an ISO effective date', () => {
    expect(termsVersion.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
