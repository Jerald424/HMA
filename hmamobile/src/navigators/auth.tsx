import { createStackNavigator } from '@react-navigation/stack';
import { useTheme } from 'src/hooks/useTheme';
import AttendanceList from 'src/screens/attendanceList';
import DocumentsDetail from 'src/screens/documents/details';
import DocumentsList from 'src/screens/documents/list';
import ExpenseDetail from 'src/screens/expenses/detail';
import ExpensesList from 'src/screens/expenses/list';
import Landing from 'src/screens/landing';
import LeaveCreate from 'src/screens/leave/create';
import LeaveList from 'src/screens/leave/list';
import Map from 'src/screens/map';
import Notifications from 'src/screens/notifications/list';
import PayslipList from 'src/screens/payslip';
import PayslipDetail from 'src/screens/payslip/detail';
import ProfileEdit from 'src/screens/profileEdit';
import BankEdit from 'src/screens/profileEdit/bank';
import PersonalEdit from 'src/screens/profileEdit/personal';
import RequestCreate from 'src/screens/request/create';
import RequestList from 'src/screens/request/list';
import TestScreen from 'src/screens/TestScreen';
import ApprovalsList from 'src/screens/approvals/list';
import ApprovalDetail from 'src/screens/approvals/detail';
import fonts from 'src/utils/fonts';
import HMAIcon from 'src/components/styled/atoms/icon';
import AttendanceHistory from 'src/screens/attendanceHistory';
import AdvanceSalaryList from 'src/screens/advanceSalary/list';
import AdvanceSalaryDetail from 'src/screens/advanceSalary/detail';
import AttendanceCorrectionList from 'src/screens/attendanceCorrection/list';
import AttendanceCorrectionDetail from 'src/screens/attendanceCorrection/detail';
import EquipmentListScreen from 'src/screens/equipments/list';
import EquipmentDetailScreen from 'src/screens/equipments/detail';
import LeaveDisplayScreen from 'src/screens/leave/display';
import NoticesListScreen from 'src/screens/notices/list';
import NoticeDetailScreen from 'src/screens/notices/detail';
import AnnouncementsList from 'src/screens/announcements/list';
import AnnouncementDetail from 'src/screens/announcements/detail';

const Stack = createStackNavigator();

export default function AuthNavigator() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors?.background,
        },
        headerTitleStyle: {
          color: colors.textSecondary,
          fontFamily: fonts.title,
        },
        headerTintColor: colors.background,
        headerBackImage: () => (
          <HMAIcon
            name="arrow_down"
            style={{ transform: [{ rotate: '90deg' }] }}
          />
        ),
      }}
    >
      <Stack.Screen
        name="Landing"
        component={Landing}
        options={{
          headerShown: false,
        }}
      />

      <Stack.Screen
        name="Map"
        component={Map}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceList"
        component={AttendanceList}
        options={{ title: 'Attendance List' }}
      />
      <Stack.Screen
        name="Approvals"
        component={ApprovalsList}
        options={{ title: 'Approvals' }}
      />
      <Stack.Screen
        name="Approval Detail"
        component={ApprovalDetail}
        options={{ title: 'Review request' }}
      />

      <Stack.Screen
        name="TestScreen"
        component={TestScreen}
        options={{ title: 'TestScreen' }}
      />
      <Stack.Screen
        name="Leave"
        component={LeaveList}
        options={{ title: 'Leave' }}
      />
      <Stack.Screen
        name="Payslip"
        component={PayslipList}
        options={{ title: 'Payslip' }}
      />
      <Stack.Screen
        name="Payslip Detail"
        component={PayslipDetail}
        options={{ title: 'Payslip Detail' }}
      />
      <Stack.Screen
        name="Leave Detail"
        component={LeaveCreate}
        options={{ title: 'Leave Detail' }}
      />
      <Stack.Screen
        name="Documents"
        component={DocumentsList}
        options={{ title: 'Documents' }}
      />
      <Stack.Screen
        name="Documents Detail"
        component={DocumentsDetail}
        options={{ title: 'Documents Detail' }}
      />
      <Stack.Screen
        name="Requests"
        component={RequestList}
        options={{ title: 'Requests' }}
      />
      <Stack.Screen
        name="Request Create"
        component={RequestCreate}
        options={{ title: 'Request Create' }}
      />
      <Stack.Screen
        name="Notifications"
        component={Notifications}
        options={{ title: 'Notifications' }}
      />
      <Stack.Screen
        name="Expenses"
        component={ExpensesList}
        options={{ title: 'Expenses' }}
      />
      <Stack.Screen
        name="Expense Detail"
        component={ExpenseDetail}
        options={{ title: 'Expense Detail' }}
      />
      <Stack.Screen
        name="Profile Edit"
        component={ProfileEdit}
        options={{ title: 'Profile Edit' }}
      />
      <Stack.Screen
        name="Personal Edit"
        component={PersonalEdit}
        options={{ title: 'Personal Edit' }}
      />
      <Stack.Screen
        name="Bank Edit"
        component={BankEdit}
        options={{ title: 'Bank Edit' }}
      />
      <Stack.Screen
        name="AttendanceHistory"
        component={AttendanceHistory}
        options={{ title: 'Attendance History' }}
      />
      <Stack.Screen
        name="AdvanceSalaryList"
        component={AdvanceSalaryList}
        options={{ title: 'Advance Salary' }}
      />
      <Stack.Screen
        name="AdvanceSalaryDetail"
        component={AdvanceSalaryDetail}
        options={{ title: 'New Advance Request' }}
      />

      <Stack.Screen
        name="AttendanceCorrectionList"
        component={AttendanceCorrectionList}
        options={{ title: 'Attendance Corrections' }}
      />
      <Stack.Screen
        name="AttendanceCorrectionDetail"
        component={AttendanceCorrectionDetail}
        options={{ title: 'New Attendance Correction' }}
      />
      <Stack.Screen
        name="EquipmentListScreen"
        component={EquipmentListScreen}
        options={{ title: 'Equipments' }}
      />
      <Stack.Screen
        name="EquipmentDetailScreen"
        component={EquipmentDetailScreen}
        options={{ title: 'Equipment Detail' }}
      />
      <Stack.Screen
        name="LeaveDisplayScreen"
        component={LeaveDisplayScreen}
        options={{ title: 'Leave Display' }}
      />
      <Stack.Screen
        name="Notices"
        component={NoticesListScreen}
        options={{ title: 'Notices' }}
      />
      <Stack.Screen
        name="Notice Detail"
        component={NoticeDetailScreen}
        options={{ title: 'Notice details' }}
      />
      <Stack.Screen
        name="Announcements"
        component={AnnouncementsList}
        options={{ title: 'HR Announcements' }}
      />
      <Stack.Screen
        name="Announcement Detail"
        component={AnnouncementDetail}
        options={{ title: 'Announcement' }}
      />
    </Stack.Navigator>
  );
}
