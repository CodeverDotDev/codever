import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  it('uses the personal, the public and the admin endpoints', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(NotificationsService);
    const http = TestBed.inject(HttpTestingController);
    const admin = `${environment.API_URL}/admin/notifications`;
    const input = { title: 'T', text: 'x', audience: 'all', endsAt: null } as const;

    let items: unknown;
    service.getForUser('u1').subscribe((result) => (items = result));
    http
      .expectOne(`${environment.API_URL}/personal/users/u1/notifications`)
      .flush({ items: [{ id: 'n1' }] });
    expect(items).toEqual([{ id: 'n1' }]);

    service.getForVisitors().subscribe((result) => (items = result));
    http
      .expectOne(`${environment.API_URL}/public/notifications`)
      .flush({ items: [{ id: 'n2' }] });
    expect(items).toEqual([{ id: 'n2' }]);

    service.list(2, 25).subscribe();
    http.expectOne({ method: 'GET', url: `${admin}?page=2&limit=25` });
    service.create(input).subscribe();
    expect(http.expectOne({ method: 'POST', url: admin }).request.body).toEqual(input);
    service.update('n1', input).subscribe();
    expect(http.expectOne({ method: 'PUT', url: `${admin}/n1` }).request.body).toEqual(input);
    service.delete('n1').subscribe();
    http.expectOne({ method: 'DELETE', url: `${admin}/n1` });
    service.publish('n1').subscribe();
    http.expectOne({ method: 'POST', url: `${admin}/n1/publish` });
    service.withdraw('n1').subscribe();
    http.expectOne({ method: 'POST', url: `${admin}/n1/withdraw` });
    http.verify();
  });
});
