import { Link, NavLink, Outlet } from 'react-router-dom';
import { Container, Nav, NavDropdown, Navbar } from 'react-bootstrap';
import { useAuth } from '../AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="d-flex flex-column min-vh-100">
      <Navbar expand="lg" variant="dark" style={{ background: 'linear-gradient(135deg, #1e3a5f, #2c5d8a)' }}>
        <Container fluid>
          <Navbar.Brand as={Link} to="/">Supplify</Navbar.Brand>
          <Navbar.Toggle aria-controls="main-nav" />
          <Navbar.Collapse id="main-nav">
            <Nav className="ms-auto">
              <Nav.Link as={NavLink} to="/" end>Home</Nav.Link>
              <Nav.Link as={NavLink} to="/requests">Request Supplies</Nav.Link>
              <Nav.Link as={NavLink} to="/inventory">Inventory</Nav.Link>
              {user.role === 'Admin' && <Nav.Link as={NavLink} to="/stock">Stock Management</Nav.Link>}
              {user.role === 'Admin' && (
                <NavDropdown title="Admin Tools" id="admin-tools">
                  <NavDropdown.Item as={NavLink} to="/reorder">Reorder Suggestions</NavDropdown.Item>
                  <NavDropdown.Item as={NavLink} to="/reports">Reports</NavDropdown.Item>
                  <NavDropdown.Item as={NavLink} to="/audit">Audit Log</NavDropdown.Item>
                </NavDropdown>
              )}
              <Nav.Link onClick={logout}>Logout</Nav.Link>
            </Nav>
          </Navbar.Collapse>
        </Container>
      </Navbar>

      <main className="flex-grow-1 container mt-4">
        <Outlet />
      </main>

      <footer className="bg-dark text-white text-center py-3 mt-4">
        <p className="mb-0">&copy; {new Date().getFullYear()} Supplify. All rights reserved.</p>
      </footer>
    </div>
  );
}
