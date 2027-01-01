import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminDashboardComponent } from './admin-dashboard.component';
import { AdminReviewQueueComponent } from './admin-review-queue/admin-review-queue.component';
import { routes } from '../app.routing';
import { adminRoutes } from './admin.module';
import { AuthGuard } from '../core/auth/auth-guard.service';

describe('admin routes', () => {
  it('lazy-loads the admin module at /admin', () => {
    const route = routes.find((candidate) => candidate.path === 'admin');

    expect(route?.loadChildren).toBeDefined();
  });

  it('requires the ROLE_ADMIN role through the AuthGuard', () => {
    const [dashboard] = adminRoutes;

    expect(dashboard.canActivate).toEqual([AuthGuard]);
    expect(dashboard.data).toEqual({ roles: ['ROLE_ADMIN'] });
  });

  it('opens the overview by default and has all areas', () => {
    const children = adminRoutes[0].children.map((child) => child.path);

    expect(adminRoutes[0].children[0]).toMatchObject({
      path: '',
      redirectTo: 'overview',
    });
    expect(children).toEqual([
      '',
      'overview',
      'public-content',
      'review-queue',
      'links',
      'notifications',
      'audit-log',
    ]);
  });

  it('links the Review queue tab to an admin-only child route', async () => {
    const queue = adminRoutes[0].children.find((child) => child.path === 'review-queue');
    expect(queue).toMatchObject({
      component: AdminReviewQueueComponent,
      canActivate: [AuthGuard],
      data: { roles: ['ROLE_ADMIN'] },
    });
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'admin', component: AdminDashboardComponent }])],
    });
    const harness = await RouterTestingHarness.create('/admin');
    const tabs = harness.routeNativeElement.querySelectorAll('a.nav-link');
    expect(tabs).toHaveLength(6);
    expect(tabs[2].textContent.trim()).toBe('Review queue');
    expect(tabs[2].getAttribute('href')).toBe('/admin/review-queue');
  });
});
