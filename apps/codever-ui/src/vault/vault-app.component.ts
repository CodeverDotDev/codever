import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-vault-root',
  template: `
    <main class="container py-5">
      <h1>Codever Vault</h1>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VaultAppComponent {}
