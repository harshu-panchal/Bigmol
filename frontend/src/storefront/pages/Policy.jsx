import { Link } from 'react-router-dom';
import { usePolicyDocument } from '../../shared/hooks/usePolicyDocument';
import { Container } from '../layout/StoreLayout';
import { PageHeader, Spinner } from '../ui';
import { formatDate } from '../lib/catalog';

const TITLES = {
  'privacy-policy': 'Privacy policy',
  'refund-policy': 'Returns & refunds',
  'terms-conditions': 'Terms & conditions',
};

/** Shows the text the admin wrote under Admin → Policies (with default fallback). */
const PolicyPage = ({ type }) => {
  const { content, updatedAt, loading } = usePolicyDocument(type);

  return (
    <>
      <PageHeader title={TITLES[type]} subtitle={updatedAt ? `Last updated ${formatDate(updatedAt)}` : undefined} showShopActions={false} />
      <Container narrow className="pt-4 lg:pt-0 pb-12">
        <nav className="flex gap-1 p-1 mb-4 rounded-xl bg-gray-100 overflow-x-auto" aria-label="Policies">
          {Object.entries(TITLES).map(([key, label]) => (
            <Link
              key={key}
              to={`/${key}`}
              replace
              aria-current={key === type ? 'page' : undefined}
              className={`flex-1 text-center whitespace-nowrap px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${key === type ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
            >
              {label}
            </Link>
          ))}
        </nav>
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
