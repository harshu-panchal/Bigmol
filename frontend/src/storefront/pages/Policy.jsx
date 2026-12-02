import { useEffect, useState } from 'react';
import api from '../../shared/utils/api';
import { Container } from '../layout/StoreLayout';
import { PageHeader, Spinner } from '../ui';
import { formatDate } from '../lib/catalog';

const TITLES = {
  'privacy-policy': 'Privacy policy',
  'refund-policy': 'Returns & refunds',
  'terms-conditions': 'Terms & conditions',
};

/** Shows the text the admin wrote under Admin → Policies. */
const PolicyPage = ({ type }) => {
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/policies/${type}`)
      .then((res) => alive && setPolicy(res?.data || null))
      .catch(() => alive && setPolicy(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [type]);

  const content = String(policy?.content || '').trim();

  return (
    <>
      <PageHeader title={TITLES[type]} subtitle={policy?.updatedAt ? `Last updated ${formatDate(policy.updatedAt)}` : undefined} showShopActions={false} />
      <Container narrow className="pt-4 lg:pt-0 pb-12">
        {loading ? (
          <Spinner label="Loading" />
        ) : content ? (
          <article className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-8 text-[15px] leading-7 text-gray-700 whitespace-pre-wrap break-words">
            {content}
          </article>
        ) : (
          <p className="mt-4 text-sm text-gray-500">This policy hasn’t been published yet.</p>
        )}
      </Container>
    </>
  );
};

export default PolicyPage;
