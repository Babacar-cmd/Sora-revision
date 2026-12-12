import { Router } from 'express';
import { AcademicController } from '../controllers/AcademicController.ts';
import { requireAuth, requirePaidAccess } from '../middlewares/authMiddleware.ts';

export const academicRoutes = Router();
academicRoutes.use(requireAuth, requirePaidAccess);

academicRoutes.get('/dashboard', AcademicController.getDashboard);
academicRoutes.get('/academics/tree', AcademicController.getTree);

academicRoutes.post('/academics/years', AcademicController.createYear);
academicRoutes.patch('/academics/years/:id', AcademicController.updateYear);
academicRoutes.delete('/academics/years/:id', AcademicController.deleteYear);

academicRoutes.post('/academics/semesters', AcademicController.createSemester);
academicRoutes.patch('/academics/semesters/:id', AcademicController.updateSemester);
academicRoutes.delete('/academics/semesters/:id', AcademicController.deleteSemester);

academicRoutes.post('/academics/units', AcademicController.createUnit);
academicRoutes.patch('/academics/units/:id', AcademicController.updateUnit);
academicRoutes.delete('/academics/units/:id', AcademicController.deleteUnit);

academicRoutes.post('/academics/subjects', AcademicController.createSubject);
academicRoutes.get('/subjects/:id', AcademicController.getSubject);
academicRoutes.patch('/subjects/:id', AcademicController.updateSubject);
academicRoutes.delete('/subjects/:id', AcademicController.deleteSubject);
